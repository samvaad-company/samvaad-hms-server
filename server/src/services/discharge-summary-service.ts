/**
 * Discharge summaries: one per admission. The patient and stay details and everything the ward recorded are suggested from the
 * records; the clinical judgement is written by the doctor. Only doctors and the hospital's Super Admin write one; whoever may see
 * the ward may read it. Once finalised it is frozen (with the header details as they were); only a Super Admin can reopen it.
 */
import {
  dischargeSummariesRepo, doctorsRepo, hospitalsRepo, ipdIvLinesRepo, ipdMedicationsRepo, ipdNotesRepo, ipdRepo, ipdVitalsRepo,
  labRepo, otRepo, patientDiagnosesRepo, patientsRepo, radiologyRepo,
} from "@/repositories";
import { type DischargeSummaryRow, type IpdAdmissionRow, type PatientRow } from "@/db/tables";
import { BadRequestError, ConflictError, ForbiddenError } from "@/lib/errors";
import { assertOwnedByHospital, scopeToHospital } from "@/services/hospital-scope";
import { audit } from "@/services/audit";
import { type Session } from "@/auth/session";
import {
  SUMMARY_EXTRAS, SUMMARY_SECTIONS, type DischargeSummaryDTO, type DischargeSummaryListItem, type SummaryContent, type SummaryFacts,
} from "@shared/types/discharge-summary";

const WRITERS = ["Doctor", "Super Admin"];
const MAX_SECTION = 8000;

const day = (v: unknown) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ""));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(v ?? "");
};
const lines = (xs: (string | false | null | undefined)[]) => [...new Set(xs.filter((x): x is string => Boolean(x && x.trim())).map((x) => x.trim()))].join("\n");

async function admissionOf(id: number, actor: Session): Promise<IpdAdmissionRow> {
  const a = await ipdRepo.getRow(id);
  assertOwnedByHospital(a, actor, "Admission");
  return a;
}

async function savedFor(a: IpdAdmissionRow): Promise<DischargeSummaryRow | undefined> {
  const { rows } = await dischargeSummariesRepo.listRows({ unpaged: true, filters: [{ column: "admission_id", op: "eq", value: a.id }] });
  return rows.find((r) => r.hospital_id === a.hospital_id);
}

async function patientOf(a: IpdAdmissionRow): Promise<PatientRow | null> {
  const p = a.patient_id ? await patientsRepo.getRow(a.patient_id) : null;
  return p && p.hospital_id === a.hospital_id ? p : null;
}

function factsOf(a: IpdAdmissionRow, p: PatientRow | null): SummaryFacts {
  return {
    patientName: p?.name ?? a.patient_name,
    age: a.patient_age,
    gender: p?.gender ?? "",
    uhid: p?.patient_code ?? a.patient_code,
    admissionNo: a.admission_no ?? "",
    admittedOn: day(a.admission_date),
    dischargedOn: day(a.discharge_date),
    ward: [a.ward, a.bed].filter(Boolean).join(" / "),
    consultant: a.doctor,
    phone: p?.phone ?? "",
    address: [p?.address, p?.city, p?.state, p?.pincode].filter(Boolean).join(", "),
    bloodGroup: p?.blood_group ?? "",
    payer: a.payer || p?.insurer || "",
    policyNumber: p?.policy_number ?? "",
    admissionType: a.admission_type ?? "",
    medicoLegal: a.is_mlc === true,
  };
}

/** What the records already say, worded as it would be written. Nothing is invented: a finding nobody recorded stays empty. */
async function suggestions(a: IpdAdmissionRow, p: PatientRow | null, actor: Session): Promise<SummaryContent> {
  const byAdmission = { unpaged: true, filters: [{ column: "admission_id", op: "eq" as const, value: a.id }] };
  const byPatient = scopeToHospital({ unpaged: true, filters: [{ column: "patient_id", op: "eq" as const, value: a.patient_id ?? -1 }] }, actor);
  const [meds, ivs, vitals, notes, labs, scans, theatre, diagnoses, hospital, doctor] = await Promise.all([
    ipdMedicationsRepo.listRows(byAdmission),
    ipdIvLinesRepo.listRows(byAdmission),
    ipdVitalsRepo.listRows(byAdmission),
    ipdNotesRepo.listRows(byAdmission),
    labRepo.listRows(byPatient),
    radiologyRepo.listRows(byPatient),
    otRepo.listRows(byPatient),
    patientDiagnosesRepo.listRows(byPatient),
    hospitalsRepo.getRow(a.hospital_id),
    a.doctor_id ? doctorsRepo.getRow(a.doctor_id) : null,
  ]);

  const from = a.admission_date.slice(0, 10);
  const to = (a.discharge_date ?? "9999-12-31").slice(0, 10);
  const inStay = (d: unknown) => { const s = String(d ?? "").slice(0, 10); return !/^\d{4}-\d{2}-\d{2}$/.test(s) || (s >= from && s <= to); };

  const history = p?.history_items ?? [];
  const historyLine = (h: { type: string; text: string; since: string }) => `${h.type}: ${h.text}${h.since ? ` (since ${h.since})` : ""}`;
  const allergies = lines([a.allergies, p?.allergies, ...history.filter((h) => h.type === "Allergy").map((h) => h.text)]);

  const first = [...vitals.rows].sort((x, y) => x.recorded_at.localeCompare(y.recorded_at))[0];
  const examination = lines([
    "General examination and vitals:",
    first?.temp_c != null && `- Temperature: ${first.temp_c} °C`,
    first?.pulse != null && `- Pulse: ${first.pulse}/min`,
    first?.bp_systolic != null && `- Blood pressure: ${first.bp_systolic}/${first.bp_diastolic ?? ""} mmHg`,
    first?.spo2 != null && `- SpO2: ${first.spo2}%`,
    first?.resp_rate != null && `- Respiratory rate: ${first.resp_rate}/min`,
    "Systemic examination:",
    "- CVS:",
    "- RS:",
    "- P/A:",
    "- CNS:",
  ]);

  const rounds = notes.rows
    .filter((n) => n.note_type !== "Diet" && !n.content.startsWith("DISCHARGE"))
    .sort((x, y) => x.note_date.localeCompare(y.note_date) || x.id - y.id);
  const byDate = new Map<string, string[]>();
  for (const n of rounds) byDate.set(n.note_date, [...(byDate.get(n.note_date) ?? []), n.content.trim()]);
  const course = [...byDate].map(([date, texts]) => `${day(date)}\n${texts.join("\n")}`).join("\n\n");

  const report = (t: { test_name: string; test_date: string; report_note: string | null; report_file: string | null; report_status: string }) =>
    `${day(t.test_date)} - ${t.test_name}: ${t.report_note?.trim() || (t.report_file ? "report attached" : t.report_status || "awaited")}`;

  return {
    allergies: allergies || (a.allergy_status === "No known allergies" ? "No known allergies" : ""),
    provisionalDiagnosis: lines(a.diagnosis.split(";")),
    finalDiagnosis: "",
    icdCodes: "",
    clinicalHistory: "",
    pastHistory: lines([...(p?.chronic_conditions ?? "").split(","), ...history.filter((h) => !["Allergy", "Addiction"].includes(h.type)).map(historyLine)]),
    habits: lines(history.filter((h) => h.type === "Addiction").map(historyLine)),
    examination,
    courseOfIllness: course,
    procedures: lines(theatre.rows.filter((o) => o.status !== "Cancelled" && inStay(o.scheduled_date)).map((o) => `${day(o.scheduled_date)} - ${o.surgery_name || o.procedure}${o.surgeon ? ` (${o.surgeon})` : ""}`)),
    investigations: lines([
      ...labs.rows.filter((t) => t.status !== "Cancelled" && inStay(t.test_date)).map(report),
      ...scans.rows.filter((t) => t.status !== "Cancelled" && inStay(t.test_date)).map(report),
    ]),
    treatmentGiven: lines([
      ...ivs.rows.map((v) => `IV ${v.fluid} ${v.volume_ml} ml`),
      ...meds.rows.map((m) => [m.medicine_name, m.dosage, m.route, m.frequency].filter(Boolean).join(" - ")),
    ]),
    dischargeTreatment: lines(meds.rows.filter((m) => m.status === "Active").map((m) => [m.medicine_name, m.dosage, m.frequency].filter(Boolean).join(" - "))),
    conditionOnDischarge: "",
    dischargeAdvice: "",
    dietAdvice: a.diet ? (/diet/i.test(a.diet) ? a.diet : `${a.diet} diet`) : "",
    followUp: "",
    consultants: lines([a.doctor, ...diagnoses.rows.filter((d) => inStay(d.recorded_on)).map((d) => d.doctor), ...rounds.filter((n) => n.note_type === "Doctor Round").map((n) => n.author)]),
    emergencyPhone: hospital?.phone ?? "",
    consultantName: doctor?.name ?? a.doctor,
    consultantQualification: doctor?.specialty ?? "",
    consultantRegNo: "",
    medicalOfficer: "",
    declarationLanguage: "English",
  };
}

export async function getDischargeSummary(admissionId: number, actor: Session): Promise<DischargeSummaryDTO> {
  const a = await admissionOf(admissionId, actor);
  const patient = await patientOf(a);
  const saved = await savedFor(a);
  const final = saved?.status === "Final";
  return {
    admissionId: a.id,
    patientId: patient?.id ?? null,
    facts: final && saved.facts ? (saved.facts as unknown as SummaryFacts) : factsOf(a, patient),
    suggested: await suggestions(a, patient, actor),
    content: saved ? (saved.content as unknown as SummaryContent) : null,
    status: saved ? saved.status : "Not started",
    version: saved?.version ?? 0,
    finalisedBy: saved?.finalised_by ?? null,
    finalisedAt: saved?.finalised_at ?? null,
    canWrite: WRITERS.includes(actor.role),
    canReopen: actor.role === "Super Admin",
  };
}

/** Only the known parts are kept, as plain text of a sane size. */
function cleanContent(raw: unknown): SummaryContent {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new BadRequestError("content must be an object");
  const input = raw as Record<string, unknown>;
  const out = {} as Record<string, string>;
  for (const key of [...SUMMARY_SECTIONS.map((s) => s.key), ...SUMMARY_EXTRAS]) {
    const value = input[key] ?? "";
    if (typeof value !== "string") throw new BadRequestError(`${key} must be text`);
    if (value.length > MAX_SECTION) throw new BadRequestError(`${key} is too long`);
    out[key] = value.replace(/\r\n/g, "\n").trim();
  }
  if (!["English", "Hindi", "Gujarati"].includes(out.declarationLanguage)) out.declarationLanguage = "English";
  return out as SummaryContent;
}

function mustWrite(actor: Session) {
  if (!WRITERS.includes(actor.role)) throw new ForbiddenError("Only a doctor or the hospital admin can write a discharge summary");
}

/** Saves the draft, or saves and finalises it. `version` is the one the writer started from, so two people don't overwrite each other. */
export async function saveDischargeSummary(admissionId: number, input: unknown, actor: Session): Promise<DischargeSummaryDTO> {
  mustWrite(actor);
  const a = await admissionOf(admissionId, actor);
  const body = (input ?? {}) as { content?: unknown; version?: unknown; finalise?: unknown };
  const content = cleanContent(body.content);
  const saved = await savedFor(a);
  if (saved?.status === "Final") throw new ConflictError("This summary is final. A hospital admin has to reopen it before it can change.");
  if (Number(body.version ?? 0) !== (saved?.version ?? 0)) throw new ConflictError("Someone else saved this summary meanwhile. Reload the page to see their changes.");

  const finalise = body.finalise === true;
  if (finalise) {
    const missing = SUMMARY_SECTIONS.filter((s) => s.required && !content[s.key]).map((s) => s.title);
    if (missing.length) throw new BadRequestError(`Fill these before finalising: ${missing.join(", ")}`);
  }
  const patch = {
    status: finalise ? ("Final" as const) : ("Draft" as const),
    content: content as unknown as Record<string, unknown>,
    facts: finalise ? (factsOf(a, await patientOf(a)) as unknown as Record<string, unknown>) : null,
    version: (saved?.version ?? 0) + 1,
    updated_by: actor.name,
    finalised_by: finalise ? actor.name : null,
    finalised_at: finalise ? new Date().toISOString() : null,
  };
  if (saved) await dischargeSummariesRepo.update(saved.id, patch);
  else await dischargeSummariesRepo.create({ hospital_id: a.hospital_id, admission_id: a.id, patient_id: a.patient_id, ...patch });
  // The audit trail records who and when, never the clinical text.
  await audit(actor, saved ? "update" : "create", "discharge_summary", a.id, { status: patch.status, version: patch.version });
  return getDischargeSummary(admissionId, actor);
}

export async function reopenDischargeSummary(admissionId: number, actor: Session): Promise<DischargeSummaryDTO> {
  if (actor.role !== "Super Admin") throw new ForbiddenError("Only the hospital admin can reopen a final discharge summary");
  const a = await admissionOf(admissionId, actor);
  const saved = await savedFor(a);
  if (saved?.status !== "Final") throw new ConflictError("This summary is not final");
  await dischargeSummariesRepo.update(saved.id, { status: "Draft", facts: null, version: saved.version + 1, finalised_by: null, finalised_at: null, updated_by: actor.name });
  await audit(actor, "update", "discharge_summary", a.id, { reopened: true });
  return getDischargeSummary(admissionId, actor);
}

export async function listDischargeSummaries(actor: Session): Promise<DischargeSummaryListItem[]> {
  const [admissions, summaries] = await Promise.all([
    ipdRepo.listRows(scopeToHospital({ unpaged: true }, actor)),
    dischargeSummariesRepo.listRows(scopeToHospital({ unpaged: true }, actor)),
  ]);
  const status = new Map(summaries.rows.map((s) => [s.admission_id, s.status]));
  return [...admissions.rows]
    .sort((x, y) => y.id - x.id)
    .slice(0, 500)
    .map((a) => ({
      admissionId: a.id, patientName: a.patient_name, uhid: a.patient_code, admissionNo: a.admission_no ?? "", admittedOn: day(a.admission_date),
      ward: a.ward, doctor: a.doctor, admissionStatus: a.status, summaryStatus: status.get(a.id) ?? "Not started",
    }));
}
