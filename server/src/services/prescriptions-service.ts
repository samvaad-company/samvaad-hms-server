/**
 * Prescriptions service — issuing prescriptions with line items and dispensing
 * them, which decrements pharmacy inventory (cross-module wiring).
 */
import { mirrorPrescriptionToWard } from "@/services/prescription-ward-sync";
import {
  prescriptionsRepo,
  prescriptionItemsRepo,
  patientsRepo,
  doctorsRepo,
  pharmacyRepo,
  medicinesRepo,
} from "@/repositories";
import { inkRowsOf } from "@/services/handwritten-rx-service";
import { prescriptionInkRepo } from "@/repositories";
import { createFollowUp } from "@/services/followups-service";
import { recordPrescriptionDiagnoses } from "@/services/diagnoses-service";
import { recordDiseaseMedicines } from "@/services/usual-medicines-service";
import { toPrescriptionDTO } from "@/repositories/mappers";
import { type QueryOptions } from "@/db/adapter";
import { transactional } from "@/db/unit-of-work";
import { TABLES } from "@/db/tables";
import { type PrescriptionRow, type PrescriptionItemRow } from "@/db/tables";
import { ConflictError, BadRequestError } from "@/lib/errors";
import { validate, validatePartial } from "@/lib/validation";
import { computePharmacyStatus, displayDate } from "@/services/helpers";
import { audit } from "@/services/audit";
import { type Session } from "@/auth/session";
import { scopeToOwnDoctor } from "@/services/doctor-scope";
import { scopeToHospital, assertOwnedByHospital } from "@/services/hospital-scope";

interface ItemInput {
  medicineId?: number;
  medicineName: string;
  dosage?: string;
  frequency?: string;
  duration?: string;
  instructions?: string;
  timing?: string;
  quantity?: string;
}

const headerSchema = {
  patientId: { type: "number", required: false },
  patientName: { type: "string", required: true, min: 2, max: 120 },
  patientAge: { type: "number", required: false, min: 0, max: 200, default: 0 },
  doctorId: { type: "number", required: false },
  doctor: { type: "string", required: false, max: 120, default: "" },
  diagnosis: { type: "string", required: true, min: 2, max: 240 },
  status: { type: "enum", required: false, values: ["Dispensed", "Pending", "Draft"], default: "Draft" },
} as const;

/** The clinical record sent with a prescription: kept as written, but only a plain object of a sane size. */
function cleanConsultation(raw: unknown): Record<string, unknown> | null {
  if (raw == null) return null;
  if (typeof raw !== "object" || Array.isArray(raw)) throw new BadRequestError("consultation must be an object");
  let json: string;
  try { json = JSON.stringify(raw); } catch { throw new BadRequestError("consultation is not valid"); }
  if (json.length > 200_000) throw new BadRequestError("consultation is too large");
  return JSON.parse(json) as Record<string, unknown>;
}

export const RX_LIST_CONFIG = {
  searchColumns: ["rx_number", "patient_name", "doctor", "diagnosis"],
  filterable: ["status", "doctor", "patient_id", "doctor_id"],
  sortable: ["prescribed_date", "patient_name", "created_at"],
  defaultSort: [{ column: "id" as const, direction: "asc" as const }],
};

export async function listPrescriptions(options: QueryOptions, actor: Session) {
  return prescriptionsRepo.list(
    scopeToHospital(scopeToOwnDoctor(options, actor, "doctor_id"), actor),
  );
}

async function loadItems(prescriptionId: number): Promise<PrescriptionItemRow[]> {
  const res = await prescriptionItemsRepo.listRows({
    filters: [{ column: "prescription_id", op: "eq", value: prescriptionId }],
    unpaged: true,
  });
  return res.rows;
}

export async function getPrescription(id: number, actor: Session) {
  const row = await prescriptionsRepo.getRow(id);
  assertOwnedByHospital(row, actor, "Prescription");
  const items = await loadItems(id);
  const dto = toPrescriptionDTO(row, items);
  const ink = row.handwritten ? (await inkRowsOf(id))[0] : undefined;
  const [patient, generics] = await Promise.all([
    row.patient_id ? patientsRepo.getRow(row.patient_id) : null,
    loadGenerics(items),
  ]);
  return {
    ...dto,
    ink: ink && ink.hospital_id === row.hospital_id ? { paper: ink.paper, pages: ink.pages } : null,
    items: dto.items.map((it) => ({ ...it, generic: it.medicineId ? (generics.get(it.medicineId) ?? null) : null })),
    patient: patient && patient.hospital_id === row.hospital_id
      ? {
          code: patient.patient_code ?? null,
          gender: patient.gender ?? null,
          allergies: patient.allergies ?? null,
          chronicConditions: patient.chronic_conditions ?? null,
          phone: patient.phone ?? null,
        }
      : null,
  };
}

/** Generic names for the medicines a prescription's items are linked to. */
async function loadGenerics(items: PrescriptionItemRow[]): Promise<Map<number, string>> {
  const ids = [...new Set(items.map((i) => i.medicine_id).filter((v): v is number => v != null))];
  const rows = await Promise.all(ids.map((id) => medicinesRepo.getRow(id)));
  const found = rows.filter((m): m is NonNullable<typeof m> => m != null && Boolean(m.generic));
  return new Map(found.map((m) => [m.id, m.generic]));
}

export async function createPrescription(input: unknown, actor: Session) {
  const data = validate(headerSchema, input);
  const rawItems = Array.isArray((input as { items?: unknown }).items)
    ? ((input as { items: ItemInput[] }).items)
    : [];

  let patientName = data.patientName;
  let patientAge = data.patientAge ?? 0;
  if (data.patientId) {
    const p = await patientsRepo.getRow(data.patientId);
    if (p) {
      patientName = p.name;
      patientAge = p.age;
    }
  }
  let doctorName = data.doctor ?? "";
  if (data.doctorId) {
    const d = await doctorsRepo.getRow(data.doctorId);
    if (d) doctorName = d.name;
  }

  const all = await prescriptionsRepo.listRows(scopeToHospital({ unpaged: true }, actor));
  const seq = all.rows.length + 1;
  const rxNumber = `RX-${displayDate().replace(/\s/g, "")}-${String(seq).padStart(3, "0")}`;

  const header = await prescriptionsRepo.create({
    hospital_id: actor.hospitalId,
    rx_number: rxNumber,
    patient_id: data.patientId ?? null,
    patient_name: patientName,
    patient_age: patientAge,
    doctor_id: data.doctorId ?? null,
    doctor: doctorName,
    diagnosis: data.diagnosis,
    medicine_count: rawItems.length,
    prescribed_date: displayDate(),
    status: data.status,
    consultation: cleanConsultation((input as { consultation?: unknown }).consultation),
    language: ["English", "Hindi", "Gujarati"].includes(String((input as { language?: unknown }).language)) ? String((input as { language?: unknown }).language) : "English",
  });

  const items: PrescriptionItemRow[] = [];
  for (const it of rawItems) {
    if (!it.medicineName) continue;
    const created = await prescriptionItemsRepo.create({
      prescription_id: header.id,
      medicine_id: it.medicineId ?? null,
      medicine_name: it.medicineName,
      dosage: it.dosage ?? "",
      frequency: it.frequency ?? "",
      duration: it.duration ?? "",
      instructions: it.instructions ?? null,
      timing: String(it.timing ?? "").trim().replace(/\s+/g, " ").slice(0, 40), // the usual four, or the doctor's own wording
      quantity: String(it.quantity ?? "").trim().slice(0, 40),
    });
    items.push(created as PrescriptionItemRow);
  }

  // The diagnoses go in the doctor's own list and in the patient's record.
  const names = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x ?? "")).filter((x) => x.trim()) : []);
  const inputBody = input as { primaryDiagnoses?: unknown; secondaryDiagnoses?: unknown };
  await recordPrescriptionDiagnoses({
    actor, patientId: data.patientId ?? null, doctorId: data.doctorId ?? null, doctorName, prescriptionId: header.id, rxNumber,
    primary: names(inputBody.primaryDiagnoses).length ? names(inputBody.primaryDiagnoses) : data.diagnosis.split(";"),
    secondary: names(inputBody.secondaryDiagnoses),
  }).catch(() => null);
  // What this doctor prescribed for each disease is remembered, so the next patient with it is offered the same medicines.
  await recordDiseaseMedicines({
    actor, doctorId: data.doctorId ?? null,
    diagnoses: names(inputBody.primaryDiagnoses).length ? names(inputBody.primaryDiagnoses) : data.diagnosis.split(";"),
    items: items.map((i) => ({ medicineId: i.medicine_id, medicineName: i.medicine_name, dosage: i.dosage, frequency: i.frequency, timing: i.timing ?? "", duration: i.duration, instructions: i.instructions ?? "" })),
  }).catch(() => null);
  // A follow-up date on the prescription also goes on the hospital's Follow-ups list, so the patient gets called.
  const followUpOn = (header.consultation as { followUp?: unknown } | null | undefined)?.followUp;
  if (data.patientId && typeof followUpOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(followUpOn)) {
    await createFollowUp(
      { patientId: data.patientId, doctorId: data.doctorId, reason: `Follow-up: ${data.diagnosis}`.slice(0, 300), dueOn: followUpOn, note: `From prescription ${rxNumber}` },
      actor,
    ).catch(() => null);
  }
  await audit(actor, "create", "prescription", header.id, { rxNumber, items: items.length });
  // For a patient who is in hospital, the medicines are also orders for the ward (the nurse station and drug chart).
  await mirrorPrescriptionToWard(header as PrescriptionRow, items).catch(() => 0);
  return toPrescriptionDTO(header as PrescriptionRow, items);
}

export async function updatePrescription(id: number, input: unknown, actor: Session) {
  const existing = await prescriptionsRepo.getRow(id);
  assertOwnedByHospital(existing, actor, "Prescription");
  const data = validatePartial(headerSchema, input);
  const patch: Record<string, unknown> = {};
  if ("diagnosis" in data) patch.diagnosis = data.diagnosis;
  if ("status" in data) patch.status = data.status;
  const row = await prescriptionsRepo.update(id, patch);
  await audit(actor, "update", "prescription", id, patch);
  const items = await loadItems(id);
  return toPrescriptionDTO(row as PrescriptionRow, items);
}

/** Comparable form of a medicine name: lowercase, no strength or packaging. */
export function medicineKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b\d+(\.\d+)?\s*(mg|mcg|ml|g|iu|%)\b/g, " ") // strip strength
    .replace(/\b(tablet|tab|capsule|cap|syrup|injection|inj|drops?)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Units to dispense for a line item, from its frequency and duration.
 * "1-0-1" (or "twice daily") over "5 days" → 2 × 5 = 10 units.
 * Falls back to 1 when the text can't be parsed.
 */
export function unitsFor(frequency: string, duration: string): number {
  const freqText = (frequency ?? "").toLowerCase();
  let perDay = 0;

  const dashed = freqText.match(/\d\s*-\s*\d\s*-\s*\d(\s*-\s*\d)?/);
  if (dashed) {
    perDay = dashed[0].split("-").reduce((sum, n) => sum + (Number(n.trim()) || 0), 0);
  } else if (/(once|1\s*(time|x)|od\b)/.test(freqText)) perDay = 1;
  else if (/(twice|2\s*(times|x)|bd\b|bid\b)/.test(freqText)) perDay = 2;
  else if (/(thrice|3\s*(times|x)|tds\b|tid\b)/.test(freqText)) perDay = 3;
  else if (/(4\s*(times|x)|qds\b|qid\b)/.test(freqText)) perDay = 4;

  const days = Number((duration ?? "").match(/\d+/)?.[0] ?? 0);
  const total = perDay * days;
  return total > 0 ? total : 1;
}

/**
 * Dispense a prescription: mark it Dispensed and decrement pharmacy stock for
 * each line item. Matching is by exact name first, then by a normalized key so
 * "Metformin 1000mg" still finds the "Metformin 500mg" stock line. Quantities
 * come from the frequency × duration rather than assuming a single unit.
 *
 * Anything that could not be matched or was short-stocked is returned so the
 * pharmacist sees it instead of the update silently doing nothing.
 */
export async function dispensePrescription(id: number, actor: Session) {
  const rx = await prescriptionsRepo.getRow(id);
  assertOwnedByHospital(rx, actor, "Prescription");
  if (rx.status === "Dispensed") {
    throw new ConflictError("Prescription is already dispensed");
  }

  const items = await loadItems(id);
  const adjustments: { name: string; units: number; from: number; to: number }[] = [];
  const unmatched: string[] = [];
  const shortStocked: { name: string; needed: number; available: number }[] = [];

  // Load stock once so fuzzy matching doesn't need a query per candidate.
  const { rows: stock } = await pharmacyRepo.listRows(scopeToHospital({ unpaged: true }, actor));
  const byKey = new Map<string, (typeof stock)[number]>();
  for (const s of stock) {
    const k = medicineKey(s.name);
    if (!byKey.has(k)) byKey.set(k, s);
  }

  await transactional("prescription.dispense", async (uow) => {
  for (const item of items) {
    const match =
      stock.find((s) => s.name === item.medicine_name) ??
      byKey.get(medicineKey(item.medicine_name));

    if (!match) {
      unmatched.push(item.medicine_name);
      continue;
    }

    const units = unitsFor(item.frequency, item.duration);
    if (match.stock < units) {
      shortStocked.push({ name: match.name, needed: units, available: match.stock });
    }
    const newStock = Math.max(0, match.stock - units);
    await uow.update(TABLES.pharmacyItems, match.id, {
      stock: newStock,
      status: computePharmacyStatus(newStock, match.min_stock, match.expiry_date),
    });
    // Keep the in-memory copy in sync for repeated medicines on one Rx.
    match.stock = newStock;
    adjustments.push({ name: match.name, units, from: match.stock + units, to: newStock });
  }
  // Status and every stock movement commit together.
  await uow.update(TABLES.prescriptions, id, { status: "Dispensed" });
  });

  const row = await prescriptionsRepo.getRow(id);
  await audit(actor, "dispense", "prescription", id, { adjustments, unmatched, shortStocked });

  return {
    ...toPrescriptionDTO(row as PrescriptionRow, items),
    dispense: { adjustments, unmatched, shortStocked },
  };
}

export async function deletePrescription(id: number, actor: Session) {
  const existing = await prescriptionsRepo.getRow(id);
  assertOwnedByHospital(existing, actor, "Prescription");
  const items = await loadItems(id);
  for (const it of items) await prescriptionItemsRepo.remove(it.id);
  for (const ink of await inkRowsOf(id)) await prescriptionInkRepo.remove(ink.id);
  await prescriptionsRepo.remove(id);
  await audit(actor, "delete", "prescription", id);
}
