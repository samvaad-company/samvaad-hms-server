/**
 * Patient mobile app: appointments, available times and reminders. The rules (the doctor's slots and per-hour quota, the one-hour cutoff,
 * three moves at most, refunds on a paid video consultation) are the ones the patient portal already uses; this only puts the answers in the
 * shape the app reads and makes sure the patient only reaches their own hospital's doctors and their own appointments.
 */
import { appointmentsRepo, doctorsRepo, hospitalsRepo, teleconsultBookingsRepo } from "@/repositories";
import { type AppointmentRow, type DoctorRow, type HospitalRow, type PatientRow } from "@/db/tables";
import { BadRequestError, NotFoundError } from "@/lib/errors";
import { localDate, parseClock } from "@/lib/clock";
import { createPortalAppointment, rescheduleForPatient } from "@/services/appointment-scheduling-service";
import { cancelForPatient, portalAvailability } from "@/services/portal-appointments-service";
import { consultationView, TELECONSULT_TYPE } from "@/services/teleconsult-service";
import { appointmentStart, slotsFor, patientRescheduleInfo, type SlotMode } from "@/services/scheduling-service";
import { addDaysTo } from "@/services/portal-common";
import { delRec, getRec, putRec } from "@/mobile/store";

const UPCOMING = new Set(["Upcoming", "Today"]);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const displayDate = (iso: string | null | undefined): string | null => (/^\d{4}-\d{2}-\d{2}$/.test(String(iso)) ? `${iso!.slice(8, 10)} ${MONTHS[Number(iso!.slice(5, 7)) - 1]} ${iso!.slice(0, 4)}` : null);
const sortKey = (a: AppointmentRow) => `${a.appointment_date} ${String(parseClock(a.appointment_time) ?? 0).padStart(4, "0")}`;

async function viewOf(a: AppointmentRow, patient: PatientRow, doctors: Map<number, DoctorRow>, hospital: HospitalRow | null) {
  const isVideo = a.type === TELECONSULT_TYPE;
  const raw = a.status;
  const status = UPCOMING.has(raw) ? "upcoming" : raw === "Completed" ? "completed" : raw === "Cancelled" ? "cancelled" : "unknown";
  const start = appointmentStart(a);
  const r = patientRescheduleInfo(a);
  const booking = isVideo && a.booking_id ? await teleconsultBookingsRepo.getRow(a.booking_id) : null;
  const video = isVideo ? consultationView(a, booking) : null;
  const d = a.doctor_id != null ? doctors.get(a.doctor_id) : undefined;
  return {
    id: String(a.id), patientId: String(patient.id), doctorId: a.doctor_id != null ? String(a.doctor_id) : null, doctorName: a.doctor, doctorSpecialty: d?.specialty ?? "",
    hospitalName: hospital?.name ?? "", hospitalPhone: hospital?.phone ?? "",
    date: displayDate(a.appointment_date), time: a.appointment_time, dateTimeIso: start?.toISOString() ?? null,
    status, rawStatus: raw, reason: a.reason ?? "", type: a.type, isUpcoming: UPCOMING.has(raw),
    isVideo, videoUrl: isVideo && raw !== "Cancelled" ? a.video_url ?? null : null, consultAmount: a.consult_amount ?? null, paymentStatus: a.payment_status ?? "",
    refunded: a.payment_status === "Refunded" || !!booking?.refunded_at,
    videoPhase: video?.phase ?? null, linkStatus: video?.linkStatus ?? null, startsAt: start?.toISOString() ?? null,
    canReschedule: r.canReschedule, rescheduleBlockedReason: r.reason, rescheduleCount: a.reschedule_count ?? 0,
  };
}

async function context(patient: PatientRow) {
  const hospital = (await hospitalsRepo.getRow(patient.hospital_id)) as HospitalRow | null;
  const { rows } = await doctorsRepo.listRows({ unpaged: true, filters: [{ column: "hospital_id", op: "eq", value: patient.hospital_id }] } as never);
  return { hospital, doctors: new Map((rows as DoctorRow[]).map((d) => [d.id, d])) };
}

async function mineOf(patient: PatientRow): Promise<AppointmentRow[]> {
  const { rows } = await appointmentsRepo.listRows({ unpaged: true, filters: [{ column: "patient_id", op: "eq", value: patient.id }] } as never);
  return (rows as AppointmentRow[]).filter((a) => a.hospital_id === patient.hospital_id);
}

export async function listAppointments(patient: PatientRow, scope: string | null) {
  const mine = await mineOf(patient);
  const up = mine.filter((a) => UPCOMING.has(a.status)).sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
  const past = mine.filter((a) => !UPCOMING.has(a.status)).sort((a, b) => sortKey(b).localeCompare(sortKey(a)));
  const ordered = scope === "upcoming" ? up : scope === "past" ? past : [...up, ...past];
  const ctx = await context(patient);
  return Promise.all(ordered.slice(0, 200).map((a) => viewOf(a, patient, ctx.doctors, ctx.hospital)));
}

async function ownRow(patient: PatientRow, id: number): Promise<AppointmentRow> {
  const a = (await appointmentsRepo.getRow(id)) as AppointmentRow | null;
  if (!a || a.patient_id !== patient.id || a.hospital_id !== patient.hospital_id) throw new NotFoundError("Appointment");
  return a;
}

export async function getAppointment(patient: PatientRow, id: number) {
  const ctx = await context(patient);
  return viewOf(await ownRow(patient, id), patient, ctx.doctors, ctx.hospital);
}

/** The doctor must be at the patient's own hospital; anything else is not found. */
async function ownDoctor(patient: PatientRow, id: number): Promise<DoctorRow> {
  const d = (await doctorsRepo.getRow(id)) as DoctorRow | null;
  if (!d || d.hospital_id !== patient.hospital_id) throw new NotFoundError("Doctor");
  return d;
}

export async function bookAppointment(patient: PatientRow, body: Record<string, unknown>) {
  const doctorId = Number(body.doctorId);
  if (!Number.isInteger(doctorId) || doctorId < 1) throw new BadRequestError("Please choose a doctor.");
  await ownDoctor(patient, doctorId);
  const reason = String(body.reason ?? "").trim();
  if (reason.length < 1 || reason.length > 500) throw new BadRequestError("Please tell us the reason for the visit.");
  const date = String(body.date ?? "");
  if (/^\d{4}-\d{2}-\d{2}$/.test(date) && date < localDate()) throw new BadRequestError("Please choose today or a later date.");
  const view = await createPortalAppointment({ patientId: patient.id, doctorId, date, time: body.time, reason });
  return { appointmentId: String(view.appointmentId) };
}

export async function cancelAppointment(patient: PatientRow, id: number) {
  await cancelForPatient(id, patient.id, {});
}

export async function rescheduleAppointment(patient: PatientRow, id: number, body: Record<string, unknown>) {
  await rescheduleForPatient(id, patient.id, { date: body.date, time: body.time });
  return getAppointment(patient, id);
}

const modeOf = (v: unknown): SlotMode => (v === "video" ? "video" : "in_person");

export async function slots(patient: PatientRow, q: URLSearchParams) {
  const doctorId = Number(q.get("doctorId"));
  if (!Number.isInteger(doctorId) || doctorId < 1) throw new BadRequestError("Please choose a doctor.");
  await ownDoctor(patient, doctorId);
  const exclude = Number(q.get("excludeAppointmentId"));
  if (q.get("excludeAppointmentId") != null && q.get("excludeAppointmentId") !== "") await ownRow(patient, exclude); // 404 unless it is the patient's own
  return slotsFor({ doctorId, date: q.get("date") ?? "", mode: modeOf(q.get("mode")), excludeAppointmentId: Number.isInteger(exclude) && exclude > 0 ? exclude : undefined });
}

export async function availability(patient: PatientRow, doctorId: number, q: URLSearchParams) {
  await ownDoctor(patient, doctorId);
  const r = await portalAvailability(patient.id, doctorId, q.get("mode"), localDate(), q.get("days") ?? "21");
  return { doctorId: String(r.doctorId), mode: r.mode, days: r.days };
}

// ── Reminders ────────────────────────────────────────────────────────────────

const REMIND_BEFORE_MIN = 60;

/** A reminder is kept for the appointment; sending push messages needs a device token and a sender (see the push route). */
export async function getReminder(patient: PatientRow, id: number) {
  await ownRow(patient, id);
  const r = await getRec("appt-remind", patient.id, String(id));
  return r ? { appointmentId: String(id), remindAt: String(r.data.remindAt), sent: r.data.sent === true } : null;
}

export async function setReminder(patient: PatientRow, id: number) {
  const a = await ownRow(patient, id);
  if (!UPCOMING.has(a.status)) throw new BadRequestError("Only an upcoming appointment can have a reminder.");
  const start = appointmentStart(a);
  const at = start ? new Date(start.getTime() - REMIND_BEFORE_MIN * 60_000) : null;
  if (!at || at.getTime() <= Date.now()) throw new BadRequestError("This appointment is too close to set a reminder.");
  await putRec("appt-remind", patient.id, String(id), { remindAt: at.toISOString(), sent: false }, patient.hospital_id);
  return getReminder(patient, id);
}

export async function clearReminder(patient: PatientRow, id: number) {
  await ownRow(patient, id);
  const r = await getRec("appt-remind", patient.id, String(id));
  if (r) await delRec(r.id);
}

void addDaysTo;
