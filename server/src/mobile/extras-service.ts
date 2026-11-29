/**
 * Patient mobile app: the visit history, notifications and their settings, the device token for push, the WhatsApp number, and the help chat.
 *
 * - Notifications are the patient's updates feed (new prescription, report ready, bill, appointment change, follow-up) shown the way the app
 *   lists them; "read" is the same read state the feed uses. The settings filter which kinds are listed.
 * - The device token is stored so a push message can be sent to the phone. Sending push needs the hospital's Firebase sender to be wired to the
 *   events (not part of this change): until then the app polls these lists.
 * - The WhatsApp number is only stored; it is not verified here.
 */
import { appointmentsRepo, hospitalsRepo, ipdRepo, labRepo, opdRepo, prescriptionsRepo, radiologyRepo } from "@/repositories";
import { type AppointmentRow, type HospitalRow, type IpdAdmissionRow, type LabTestRow, type OpdVisitRow, type PatientRow, type PrescriptionRow, type RadiologyTestRow } from "@/db/tables";
import { AppError, BadRequestError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { getConfig } from "@/config/env";
import { localDate } from "@/lib/clock";
import { portalMarkUpdatesRead, portalUpdates } from "@/services/portal-updates-service";
import { getRec, listRecs, putRec } from "@/mobile/store";
import { prettyDate } from "@/mobile/medicines-service";

const byPatient = (id: number) => ({ unpaged: true, filters: [{ column: "patient_id", op: "eq", value: id }] }) as never;

// ── History ──────────────────────────────────────────────────────────────────

export async function history(patient: PatientRow) {
  const h = (await hospitalsRepo.getRow(patient.hospital_id)) as HospitalRow | null;
  const hospitalName = h?.name ?? "";
  const mine = <T extends { hospital_id: number }>(rows: unknown) => (rows as T[]).filter((r) => r.hospital_id === patient.hospital_id);
  const events: { id: string; type: string; title: string; subtitle: string; date: string | null; sortKey: number; status: string; hospitalName: string; href: string | null }[] = [];
  const add = (id: string, type: string, title: string, subtitle: string, iso: string | null | undefined, status: string, href: string | null) => {
    const ms = Date.parse(String(iso ?? ""));
    events.push({ id, type, title, subtitle, date: prettyDate(iso), sortKey: Number.isNaN(ms) ? 0 : ms, status, hospitalName, href });
  };
  for (const v of mine<OpdVisitRow>((await opdRepo.listRows(byPatient(patient.id))).rows)) add(`opd-${v.id}`, "opd_visit", "OPD visit", v.doctor ? `${v.doctor}${v.reason ? ` · ${v.reason}` : ""}` : v.reason ?? "", v.check_in_at ?? v.created_at, String(v.status ?? ""), null);
  for (const a of mine<IpdAdmissionRow>((await ipdRepo.listRows(byPatient(patient.id))).rows)) add(`ipd-${a.id}`, "ipd_admission", "Hospital admission", [a.diagnosis, a.ward].filter(Boolean).join(" · "), a.admission_date, a.status, null);
  for (const a of mine<AppointmentRow>((await appointmentsRepo.listRows(byPatient(patient.id))).rows)) add(`appt-${a.id}`, "appointment", `Appointment with ${a.doctor}`, a.reason ?? "", `${a.appointment_date}T00:00:00Z`, a.status, null);
  for (const r of mine<PrescriptionRow>((await prescriptionsRepo.listRows(byPatient(patient.id))).rows)) if (r.status !== "Draft") add(`rx-${r.id}`, "prescription", `Prescription ${r.rx_number}`, `${r.doctor}${r.diagnosis ? ` · ${r.diagnosis}` : ""}`, r.created_at, r.status, `/prescriptions/${r.id}`);
  for (const t of mine<LabTestRow>((await labRepo.listRows(byPatient(patient.id))).rows)) if (t.status !== "Cancelled") add(`lab-${t.id}`, "lab_test", t.test_name, t.doctor ?? "", t.test_date || t.created_at, t.report_file ? "Completed" : "In progress", null);
  for (const t of mine<RadiologyTestRow>((await radiologyRepo.listRows(byPatient(patient.id))).rows)) if (t.status !== "Cancelled") add(`radiology-${t.id}`, "radiology_test", t.test_name, t.doctor ?? "", t.test_date || t.created_at, t.report_file ? "Completed" : "In progress", null);
  return events.sort((a, b) => b.sortKey - a.sortKey).slice(0, 300);
}

// ── Notifications and their settings ─────────────────────────────────────────

const DEFAULT_PREFS = { medicineReminders: true, appointmentReminders: true, prescriptionNotifications: true, reportNotifications: true, paused: false };
type Prefs = typeof DEFAULT_PREFS;

export async function getPrefs(patient: PatientRow): Promise<Prefs> {
  const r = await getRec("notif-prefs", patient.id, "main");
  return { ...DEFAULT_PREFS, ...((r?.data ?? {}) as Partial<Prefs>) };
}

export async function setPrefs(patient: PatientRow, body: Record<string, unknown>): Promise<Prefs> {
  const next = { ...(await getPrefs(patient)) };
  for (const k of Object.keys(DEFAULT_PREFS) as (keyof Prefs)[]) {
    if (!(k in body)) continue;
    if (typeof body[k] !== "boolean") throw new BadRequestError("Each setting must be on or off.");
    next[k] = body[k] as boolean;
  }
  await putRec("notif-prefs", patient.id, "main", next, patient.hospital_id);
  return next;
}

const KIND: Record<string, string> = { prescription: "prescription", report: "report", appointment: "appointment" };

export async function notifications(patient: PatientRow) {
  const prefs = await getPrefs(patient);
  const feed = await portalUpdates(patient.id, null, 100);
  return feed
    .filter((u) => (u.type !== "prescription" || prefs.prescriptionNotifications) && (u.type !== "report" || prefs.reportNotifications) && (u.type !== "appointment" || prefs.appointmentReminders))
    .map((u) => ({ id: u.id, type: KIND[u.type] ?? "general", title: u.title, message: u.text ?? "", isRead: u.read, createdAt: u.at }));
}

export async function markNotificationRead(patient: PatientRow, id: string) {
  await portalMarkUpdatesRead(patient.id, { ids: [id] });
}

export async function markAllRead(patient: PatientRow) {
  await portalMarkUpdatesRead(patient.id, { all: true });
}

// ── Device token, WhatsApp ───────────────────────────────────────────────────

export async function saveFcmToken(patient: PatientRow, raw: unknown) {
  const token = String(raw ?? "").trim();
  if (token.length < 20 || token.length > 4096) throw new BadRequestError("That device token isn't valid.");
  await putRec("fcm", patient.id, token.slice(-64), { token, at: new Date().toISOString() }, patient.hospital_id);
}

export async function getWhatsapp(patient: PatientRow) {
  const r = await getRec("wa", patient.id, "main");
  return { whatsappNumber: String(r?.data.whatsappNumber ?? ""), connected: !!r };
}

export async function setWhatsapp(patient: PatientRow, raw: unknown) {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15) throw new BadRequestError("Enter a valid WhatsApp number.");
  await putRec("wa", patient.id, "main", { whatsappNumber: digits }, patient.hospital_id);
  return getWhatsapp(patient);
}

// ── Help chat ────────────────────────────────────────────────────────────────

const DAILY_MESSAGES = 40;
const HELP_PROMPT =
  "You are the help assistant inside a hospital's patient app. Help the patient use the app: booking, rescheduling and cancelling appointments, " +
  "seeing available times, prescriptions and medicine reminders, bills, reports and uploading documents, updating their details. " +
  "Keep answers short, plain and kind. You are not a doctor: never diagnose or recommend medicines or doses; for anything medical tell them to " +
  "speak to their doctor, and for an emergency to call the hospital or emergency services at once. Never ask for passwords or one-time codes.";

export async function helpChat(patient: PatientRow, rawMessages: unknown): Promise<string> {
  const messages = (Array.isArray(rawMessages) ? rawMessages : []).slice(-12) as { role?: unknown; content?: unknown }[];
  const clean = messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", text: String(m.content ?? "").trim().slice(0, 2000) })).filter((m) => m.text);
  if (clean.length === 0 || clean[clean.length - 1].role !== "user") throw new BadRequestError("Please type your question.");
  const today = localDate();
  const used = await getRec("help-count", patient.id, today);
  if (Number(used?.data.n ?? 0) >= DAILY_MESSAGES) throw new AppError(429, "RATE_LIMITED", "You have reached today's limit for help messages. Please try again tomorrow, or call the hospital.");
  const { geminiApiKey: key, geminiModel } = getConfig();
  if (!key) throw new AppError(502, "INTERNAL", "The help assistant isn't available right now. Please try again later.");
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent?key=${key}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(20_000),
    body: JSON.stringify({ systemInstruction: { parts: [{ text: HELP_PROMPT }] }, contents: clean.map((m) => ({ role: m.role, parts: [{ text: m.text }] })), generationConfig: { temperature: 0.3, maxOutputTokens: 600 } }),
  }).catch(() => null);
  if (!res || !res.ok) {
    logger.warn("mobile.help.failed", { status: res?.status ?? 0 });
    throw new AppError(502, "INTERNAL", "The help assistant isn't available right now. Please try again later.");
  }
  const json = (await res.json().catch(() => null)) as { candidates?: { content?: { parts?: { text?: string }[] } }[] } | null;
  const reply = json?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim();
  if (!reply) throw new AppError(502, "INTERNAL", "The help assistant couldn't answer that. Please try again.");
  await putRec("help-count", patient.id, today, { n: Number(used?.data.n ?? 0) + 1 }, patient.hospital_id);
  return reply;
}

void listRecs;
