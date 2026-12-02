/**
 * Patient mobile app: the patient's prescriptions in the app's shape, and the medicine reminder plan: what to take today, and marking each
 * dose taken or skipped. The prescriptions are the hospital's own (the same rows the half prescription comes from).
 *
 * A prescription's pattern is Morning-Afternoon-Night (a fourth number is the evening dose). The patient sets breakfast, lunch and dinner
 * times once per prescription; the morning dose is taken at breakfast time, the afternoon dose at lunch, the night dose at dinner, the evening
 * dose at 17:00. The plan runs from the day it is set for as many days as the longest medicine lasts.
 */
import { prescriptionItemsRepo, prescriptionsRepo } from "@/repositories";
import { type PatientRow, type PrescriptionItemRow, type PrescriptionRow } from "@/db/tables";
import { BadRequestError, NotFoundError } from "@/lib/errors";
import { localDate } from "@/lib/clock";
import { toPattern } from "@shared/lib/prescriptions/remarks";
import { addDaysTo, dayOf } from "@/services/portal-common";
import { getRec, listRecs, putRec } from "@/mobile/store";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const prettyDate = (iso: string | null | undefined): string | null => (/^\d{4}-\d{2}-\d{2}/.test(String(iso)) ? `${String(iso).slice(8, 10)} ${MONTHS[Number(String(iso).slice(5, 7)) - 1]} ${String(iso).slice(0, 4)}` : null);

const SLOTS = [
  { key: "morning", label: "Breakfast", meal: "breakfastTime" },
  { key: "afternoon", label: "Lunch", meal: "lunchTime" },
  { key: "night", label: "Dinner", meal: "dinnerTime" },
  { key: "evening", label: "Evening", meal: "" },
] as const;

/** Which parts of the day a medicine is taken: from "1-0-1" (or an older "BD" / "TDS"). */
export function slotKeys(frequency: string | null | undefined): string[] {
  const p = toPattern(frequency) || "";
  if (/^\d(-\d){2,3}$/.test(p)) {
    const n = p.split("-").map(Number);
    // The pattern is Morning-Afternoon-Night; a fourth number is the evening dose.
    const keys = ["morning", "afternoon", "night", "evening"];
    return n.map((v, i) => (v > 0 ? keys[i] : "")).filter(Boolean);
  }
  return [];
}

const daysOf = (duration: string | null | undefined): number => {
  const m = /^(\d+)\s*(day|week|month)s?$/i.exec(String(duration ?? "").trim());
  if (!m) return 0;
  return Number(m[1]) * (m[2].toLowerCase() === "week" ? 7 : m[2].toLowerCase() === "month" ? 30 : 1);
};

async function itemsOf(rxId: number): Promise<PrescriptionItemRow[]> {
  const { rows } = await prescriptionItemsRepo.listRows({ unpaged: true, filters: [{ column: "prescription_id", op: "eq", value: rxId }] } as never);
  return (rows as PrescriptionItemRow[]).filter((i) => String(i.medicine_name ?? "").trim()).sort((a, b) => a.id - b.id);
}

async function ownRx(patient: PatientRow, id: number): Promise<PrescriptionRow> {
  const rx = (await prescriptionsRepo.getRow(id)) as PrescriptionRow | null;
  if (!rx || rx.patient_id !== patient.id || rx.hospital_id !== patient.hospital_id || rx.status === "Draft") throw new NotFoundError("Prescription");
  return rx;
}

const listView = (rx: PrescriptionRow, count: number) => ({
  id: String(rx.id), patientId: String(rx.patient_id), doctorId: rx.doctor_id != null ? String(rx.doctor_id) : null, doctorName: rx.doctor,
  date: prettyDate(rx.created_at), diagnosis: rx.diagnosis ?? "", notes: "", status: rx.status, itemCount: count, handwritten: rx.handwritten === true,
});

export async function listPrescriptions(patient: PatientRow) {
  const { rows } = await prescriptionsRepo.listRows({ unpaged: true, filters: [{ column: "patient_id", op: "eq", value: patient.id }] } as never);
  const mine = (rows as PrescriptionRow[]).filter((r) => r.hospital_id === patient.hospital_id && r.status !== "Draft").sort((a, b) => b.id - a.id).slice(0, 100);
  return mine.map((r) => listView(r, r.medicine_count));
}

export async function prescriptionDetail(patient: PatientRow, id: number) {
  const rx = await ownRx(patient, id);
  const items = await itemsOf(rx.id);
  return {
    ...listView(rx, items.length),
    items: items.map((i) => ({
      id: String(i.id), prescriptionId: String(rx.id), medicineId: i.medicine_id != null ? String(i.medicine_id) : null, medicineName: i.medicine_name,
      dosage: i.dosage ?? "", frequency: toPattern(i.frequency) || i.frequency || "", duration: i.duration ?? "", instructions: i.instructions ?? "", timing: slotKeys(i.frequency),
    })),
  };
}

// ── Reminder plan ────────────────────────────────────────────────────────────

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export async function getPlan(patient: PatientRow, rxId: number) {
  await ownRx(patient, rxId);
  const r = await getRec("rx-plan", patient.id, String(rxId));
  if (!r) return null;
  const d = r.data as { mealTimes: Record<string, string>; startDate: string; durationDays: number };
  const fb = await getRec("rx-feedback", patient.id, String(rxId));
  return { prescriptionId: String(rxId), mealTimes: d.mealTimes, startDate: d.startDate, durationDays: d.durationDays, feedbackSent: !!fb };
}

export async function setPlan(patient: PatientRow, rxId: number, body: Record<string, unknown>) {
  const rx = await ownRx(patient, rxId);
  const t = { breakfast: String(body.breakfastTime ?? ""), lunch: String(body.lunchTime ?? ""), dinner: String(body.dinnerTime ?? "") };
  for (const v of Object.values(t)) if (!HHMM.test(v)) throw new BadRequestError("Use HH:mm, e.g. 08:30");
  const items = await itemsOf(rx.id);
  const durationDays = Math.max(1, ...items.map((i) => daysOf(i.duration)), 1);
  await putRec("rx-plan", patient.id, String(rx.id), { mealTimes: t, startDate: localDate(), durationDays }, patient.hospital_id);
}

export async function sendFeedback(patient: PatientRow, rxId: number, body: Record<string, unknown>) {
  await ownRx(patient, rxId);
  const feeling = String(body.feeling ?? "");
  if (!["great", "okay", "not_well"].includes(feeling)) throw new BadRequestError("Choose how you are feeling.");
  const notes = String(body.notes ?? "").trim();
  if (notes.length > 1000) throw new BadRequestError("Notes can be up to 1000 characters.");
  await putRec("rx-feedback", patient.id, String(rxId), { feeling, notes, at: new Date().toISOString() }, patient.hospital_id);
}

// ── Today's medicines ────────────────────────────────────────────────────────

export async function todayMedicines(patient: PatientRow) {
  const today = localDate();
  const plans = await listRecs("rx-plan", patient.id);
  const logs = new Map((await listRecs("dose-log", patient.id)).filter((l) => l.data.date === today).map((l) => [l.key, l]));
  const out: Record<string, unknown>[] = [];
  for (const plan of plans) {
    const d = plan.data as { mealTimes: Record<string, string>; startDate: string; durationDays: number };
    if (today < d.startDate || today > addDaysTo(d.startDate, Math.max(1, d.durationDays) - 1)) continue;
    const rxId = Number(plan.key);
    const rx = (await prescriptionsRepo.getRow(rxId)) as PrescriptionRow | null;
    if (!rx || rx.patient_id !== patient.id) continue;
    for (const item of await itemsOf(rxId)) {
      const days = daysOf(item.duration);
      if (days && today > addDaysTo(d.startDate, days - 1)) continue; // this medicine's course is over
      for (const slot of SLOTS) {
        if (!slotKeys(item.frequency).includes(slot.key)) continue;
        const time = slot.meal ? d.mealTimes[slot.meal.replace("Time", "")] : "17:00";
        const key = `${item.id}:${today}:${time}`;
        const log = logs.get(key);
        out.push({
          id: `${item.id}-${time}`, prescriptionId: String(rxId), prescriptionItemId: String(item.id), medicineName: item.medicine_name, dosage: item.dosage ?? "",
          instructions: item.instructions ?? "", scheduledTime: time, scheduledLabel: slot.label, status: (log?.data.status as string | undefined) ?? "pending", logId: log ? String(log.id) : null,
        });
      }
    }
  }
  return out.sort((a, b) => String(a.scheduledTime).localeCompare(String(b.scheduledTime)));
}

export async function markDose(patient: PatientRow, body: Record<string, unknown>) {
  const notFound = new NotFoundError("Dose");
  notFound.message = "Couldn't update this dose.";
  const itemId = Number(body.prescriptionItemId);
  const time = String(body.scheduledTime ?? "");
  const status = String(body.status ?? "");
  if (!Number.isInteger(itemId) || !HHMM.test(time) || !["taken", "skipped"].includes(status)) throw notFound;
  const item = (await prescriptionItemsRepo.getRow(itemId)) as PrescriptionItemRow | null;
  if (!item) throw notFound;
  const rx = (await prescriptionsRepo.getRow(item.prescription_id)) as PrescriptionRow | null;
  if (!rx || rx.patient_id !== patient.id) throw notFound;
  const today = localDate();
  await putRec("dose-log", patient.id, `${itemId}:${today}:${time}`, { date: today, status, at: new Date().toISOString() }, patient.hospital_id);
}

void dayOf;
