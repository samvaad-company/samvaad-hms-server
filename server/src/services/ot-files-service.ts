/**
 * OT sheets. An "OT file" is one surgery of one admission, and holds the paper forms of the theatre: the patient
 * checklist, pre-operative assessment, anaesthesia record and operative notes, plus the consents made for it.
 *
 *   - What the hospital already knows (patient, admission, doctors, allergies, ward vitals, the OT booking, signed
 *     consents) is filled in and ticked automatically, and says where it came from. It is worked out on every read, so
 *     it stays current until someone saves their own value or the sheet is signed.
 *   - Every saved box keeps who saved it and when. Confirmations with the patient (sign in, time out, counts) are never
 *     ticked by the system.
 *   - A sheet closes when its signatures are in; what the system had filled is then written onto it, so the record no
 *     longer changes. Reopening needs a reason and is audited.
 */
import {
  otFilesRepo, ipdRepo, patientsRepo, otRepo, doctorsRepo, signatureRequestsRepo, ipdVitalsRepo,
  preauthFormsRepo, tpaClaimsRepo, labRepo, patientDiagnosesRepo,
} from "@/repositories";
import { signatureStatusOf } from "@/repositories/mappers";
import {
  type OtFileRow, type IpdAdmissionRow, type PatientRow, type OtScheduleRow, type SignatureRequestRow, type IpdVitalRow,
  type PreauthFormRow, type TpaClaimRow, type LabTestRow, type PatientDiagnosisRow,
} from "@/db/tables";
import { BadRequestError, ConflictError, ForbiddenError, ValidationError } from "@/lib/errors";
import { localDate, localMinutes, hhmm } from "@/lib/clock";
import { withKeyLocks } from "@/lib/key-lock";
import { audit } from "@/services/audit";
import { isoDate } from "@/services/helpers";
import { type Session } from "@/auth/session";
import { scopeToHospital, assertOwnedByHospital, requireHospitalId } from "@/services/hospital-scope";
import { listTemplates } from "@/services/consent-templates-service";
import { makeConsent } from "@/services/consents-service";
import {
  BUILT_IN_OT_ROLES, CHART_EVENTS, CHART_MAX_COLUMNS, CHART_ROWS, CHECKLIST_SECTIONS, OT_CASE_TYPES, OT_SHEETS, OT_SIGNOFFS, SHEET_GROUPS,
  checkOf, fieldKey, sheetLocked,
  type OtAuto, type OtCaseHeader, type OtConsentRef, type OtConsentRole, type OtField, type OtFileDTO, type OtFileOptionsDTO,
  type OtFileSummaryDTO, type OtPatientFacts, type OtSheetId, type OtValue,
} from "@shared/types/ot-sheets";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (iso: string) => { const [, m, d] = iso.slice(0, 10).split("-").map(Number); return `${d} ${MONTHS[m - 1] ?? ""}`; };
const stamp = (iso: string) => `${day(localDate(new Date(iso)))}, ${hhmm(localMinutes(new Date(iso)))}`;
const fileNo = (id: number) => `OTS-${String(id).padStart(4, "0")}`;
const lockKey = (id: number) => `ot-file:${id}`;

// ── Every box there is ───────────────────────────────────────────────────────

const FIELDS = new Map<string, OtField>();
for (const [sheet, groups] of Object.entries(SHEET_GROUPS)) for (const g of groups!) for (const f of g.fields) FIELDS.set(fieldKey(sheet, f.id), f);
for (const s of CHECKLIST_SECTIONS) for (const f of s.extra ?? []) FIELDS.set(fieldKey("checklist", f.id), f);
const CHECKS = new Set(CHECKLIST_SECTIONS.flatMap((s) => s.items.map((i) => fieldKey("checklist", i.id))));

const sheetOf = (key: string) => key.slice(0, key.indexOf(":")) as OtSheetId;

/** The value as it is stored, or a message saying what is wrong with it. */
function parseValue(key: string, raw: unknown): OtValue {
  const bad = (message: string): never => { throw new ValidationError([{ field: key, message }]); };
  const text = (v: unknown, max: number) => {
    if (typeof v !== "string") bad("must be text");
    const s = (v as string).trim();
    if (s.length > max) bad(`is too long (${max} characters at most)`);
    return s;
  };
  if (CHECKS.has(key)) {
    const v = raw as { done?: unknown; na?: unknown; remarks?: unknown } | null;
    if (!v || typeof v !== "object" || typeof v.done !== "boolean") bad("must say whether it is done");
    const na = v!.na === true && v!.done !== true;
    return { done: v!.done as boolean, ...(na ? { na: true } : {}), ...(v!.remarks ? { remarks: text(v!.remarks, 200) } : {}) };
  }
  const field = FIELDS.get(key);
  if (!field) return bad("isn't a box on any OT sheet");
  switch (field.type) {
    case "tick": return typeof raw === "boolean" ? raw : bad("must be ticked or not");
    case "choice": {
      const s = text(raw, 60);
      return s === "" || field.options!.includes(s) ? s : bad(`must be one of ${field.options!.join(", ")}`);
    }
    case "multi": {
      if (!Array.isArray(raw) || !raw.every((x) => field.options!.includes(x as string))) return bad(`must be chosen from ${field.options!.join(", ")}`);
      return field.options!.filter((o) => (raw as string[]).includes(o));
    }
    case "date": { const s = text(raw, 10); return s === "" || /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : bad("must be a date"); }
    case "time": { const s = text(raw, 5); return s === "" || /^([01]\d|2[0-3]):[0-5]\d$/.test(s) ? s : bad("must be a time like 09:30"); }
    case "textarea": return text(raw, 6000);
    case "chart": {
      if (!Array.isArray(raw) || raw.length > CHART_MAX_COLUMNS) return bad(`can have up to ${CHART_MAX_COLUMNS} time columns`);
      return raw.map((col) => {
        const out: Record<string, string> = {};
        for (const r of CHART_ROWS) {
          const v = (col as Record<string, unknown> | null)?.[r.id];
          if (v == null || v === "") continue;
          out[r.id] = text(String(v), 40);
        }
        if (out.event && !(CHART_EVENTS as readonly string[]).includes(out.event)) bad(`the event must be ${CHART_EVENTS.filter(Boolean).join(" or ")}`);
        return out;
      });
    }
    default: return text(raw, 300);
  }
}

// ── The records the sheets are filled from ───────────────────────────────────

async function ownedFile(id: number, actor: Session): Promise<OtFileRow> {
  const row = await otFilesRepo.getRow(id);
  assertOwnedByHospital(row, actor, "OT file");
  return row as OtFileRow;
}

const byPatient = (patientId: number, actor: Session) => scopeToHospital({ unpaged: true, filters: [{ column: "patient_id", op: "eq" as const, value: patientId }] }, actor);

/** Which roles each consent template counts as. */
async function templateRoles(actor: Session): Promise<Map<string, OtConsentRole[]>> {
  const out = new Map<string, OtConsentRole[]>();
  for (const t of await listTemplates(actor)) {
    const roles = BUILT_IN_OT_ROLES[t.key] ?? (t.otRole ? [t.otRole as OtConsentRole] : []);
    if (roles.length) out.set(t.key, roles);
  }
  return out;
}

/** Consents that count for this surgery: made from this file, or made during this admission and not for another surgery. */
function consentsOf(file: OtFileRow, admissionDate: string, all: SignatureRequestRow[], roles: Map<string, OtConsentRole[]>): OtConsentRef[] {
  return all
    .filter((c) => c.patient_id != null && c.patient_id === file.patient_id)
    .filter((c) => c.ot_file_id === file.id || (c.ot_file_id == null && roles.has(c.template_key ?? "") && (!admissionDate || localDate(new Date(c.sent_at)) >= admissionDate)))
    .sort((a, b) => b.id - a.id)
    .map((c) => ({
      id: c.id, roles: roles.get(c.template_key ?? "") ?? [], templateKey: c.template_key ?? "", formTitle: c.form_title, language: c.language,
      status: signatureStatusOf(c), signerName: c.signer_name ?? null, signedAt: c.signed_at ?? null,
    }));
}

function patientFacts(file: OtFileRow, admission: IpdAdmissionRow | null, patient: PatientRow | null, diagnoses: PatientDiagnosisRow[]): OtPatientFacts {
  const history = (patient?.history_items ?? []).filter((h) => h.type !== "Allergy" && h.text).map((h) => `${h.text}${h.since ? ` (since ${h.since})` : ""}`);
  const chronic = String(patient?.chronic_conditions ?? "").split(/[;\n]/).map((s) => s.trim()).filter(Boolean);
  const illnesses = [...new Set([...chronic, ...history, ...diagnoses.map((d) => d.name)])].slice(0, 20);
  const recorded = [patient?.allergies, ...(patient?.history_items ?? []).filter((h) => h.type === "Allergy").map((h) => h.text)].map((s) => String(s ?? "").trim()).filter(Boolean);
  return {
    name: patient?.name ?? file.patient_name,
    uhid: patient?.patient_code ?? file.uhid,
    ipdNo: admission?.admission_no ?? file.ipd_no,
    age: patient?.age ?? admission?.patient_age ?? null,
    sex: patient?.gender ?? "",
    address: [patient?.address, patient?.address_line2, patient?.city, patient?.state, patient?.pincode].filter(Boolean).join(", "),
    phone: patient?.phone ?? "",
    bloodGroup: patient?.blood_group ?? "",
    language: patient?.language ?? "",
    ward: admission?.ward ?? file.ward,
    bed: admission?.bed ?? "",
    admissionDate: admission?.admission_date ? isoDate(admission.admission_date) : "",
    admittingDoctor: admission?.doctor ?? "",
    admissionStatus: admission?.status ?? "",
    payer: admission?.payer || "Self pay",
    allergyStatus: admission?.allergy_status ?? "",
    allergies: admission?.allergies || [...new Set(recorded)].join(", "),
    illnesses,
  };
}

const ANAESTHESIA_SHORT: Record<string, string> = { "General (GA)": "GA", Spinal: "SA", Epidural: "Regional block", Local: "LA" };

interface Sources {
  facts: OtPatientFacts;
  patient: PatientRow | null;
  booking: OtScheduleRow | null;
  vitals: IpdVitalRow[];
  consents: OtConsentRef[];
  preauth: PreauthFormRow[];
  claims: TpaClaimRow[];
  labs: LabTestRow[];
  roles: Map<string, OtConsentRole[]>;
}

/** What the system can fill in or tick by itself, and notes that help with what it can't. */
function autoFill(file: OtFileRow, header: OtCaseHeader, s: Sources): { auto: Record<string, OtAuto>; hints: Record<string, string> } {
  const auto: Record<string, OtAuto> = {};
  const hints: Record<string, string> = {};
  const put = (key: string, v: OtValue | null | undefined, source: string) => { if (v != null && v !== "") auto[key] = { v, source }; };
  const tick = (item: string, source: string) => put(fieldKey("checklist", item), { done: true, remarks: source.slice(0, 200) }, "Hospital records");
  const na = (item: string, why: string) => put(fieldKey("checklist", item), { done: false, na: true, remarks: why }, "Hospital records");
  const hint = (item: string, text: string) => { hints[fieldKey("checklist", item)] = text; };
  const signed = (id: string) => file.signoffs?.[id];

  // Pre-operative assessment
  put("preop:date", header.surgeryDate, "Surgery date");
  put("preop:complaints", s.patient?.reason, "Patient record");
  put("preop:diagnosis", header.diagnosis, "Case details");
  put("preop:anaesthesia", ANAESTHESIA_SHORT[s.booking?.anaesthesia_type ?? ""], "OT booking");
  const latest = s.vitals[0];
  if (latest) {
    const from = `Ward vitals ${stamp(latest.recorded_at)}`;
    put("preop:bp", latest.bp_systolic != null && latest.bp_diastolic != null ? `${latest.bp_systolic}/${latest.bp_diastolic}` : "", from);
    put("preop:pulse", latest.pulse != null ? String(latest.pulse) : "", from);
    put("preop:spo2", latest.spo2 != null ? String(latest.spo2) : "", from);
    put("preop:rr", latest.resp_rate != null ? String(latest.resp_rate) : "", from);
  }

  // Anaesthesia record and operative notes
  put("anaesthesia:date", header.surgeryDate, "Surgery date");
  put("anaesthesia:anaesthesiologist", header.anaesthetist, "Case details");
  put("opnote:date", header.surgeryDate, "Surgery date");
  put("opnote:surgery", header.procedure, "Case details");
  put("opnote:doctor", header.surgeon, "Case details");
  if (s.booking?.started_at) put("opnote:start", hhmm(localMinutes(new Date(s.booking.started_at))), "OT booking");
  if (s.booking?.ended_at) put("opnote:end", hhmm(localMinutes(new Date(s.booking.ended_at))), "OT booking");

  // Transfers: ward vitals from around the surgery
  const transferVitals = (prefix: "toOt" | "fromOt", v: IpdVitalRow, item: string) => {
    const from = `Ward vitals ${stamp(v.recorded_at)}`;
    const bp = v.bp_systolic != null && v.bp_diastolic != null ? `${v.bp_systolic}/${v.bp_diastolic}` : "";
    for (const [id, val] of [["Bp", bp], ["Pr", v.pulse], ["Rr", v.resp_rate], ["Spo2", v.spo2], ["Temp", v.temp_c != null ? `${v.temp_c} °C` : null]] as const) {
      put(fieldKey("checklist", `${prefix}${id}`), val == null ? "" : String(val), from);
    }
    tick(item, from);
  };
  if (header.surgeryDate) {
    const dayBefore = new Date(`${header.surgeryDate}T12:00:00Z`);
    dayBefore.setUTCDate(dayBefore.getUTCDate() - 1);
    const from = dayBefore.toISOString().slice(0, 10);
    const startedAt = s.booking?.started_at ?? null;
    const before = s.vitals.find((v) => { const d = localDate(new Date(v.recorded_at)); return d >= from && d <= header.surgeryDate && (!startedAt || v.recorded_at <= startedAt); });
    if (before) transferVitals("toOt", before, "tro1");
  }
  const endedAt = s.booking?.ended_at;
  const after = endedAt ? [...s.vitals].reverse().find((v) => v.recorded_at >= endedAt) : undefined;
  if (after) transferVitals("fromOt", after, "tfo1");

  // 1. Admission
  if (s.facts.ipdNo) tick("adm1", `IPD ${s.facts.ipdNo} · UHID ${s.facts.uhid}`);
  if (header.diagnosis && header.procedure) tick("adm2", `${header.diagnosis} · ${header.procedure}`);
  else hint("adm2", "Add the diagnosis and the planned procedure to the case details");
  tick("adm3", header.caseType);
  if (s.facts.payer === "Self pay") na("adm4", "Self pay");
  else {
    const approved = s.claims.find((c) => /approved|settled|paid/i.test(c.status));
    const ready = s.preauth.find((p) => p.status === "Ready" && (p.admission_id === file.admission_id || p.admission_id == null));
    if (approved) tick("adm4", `${s.facts.payer}: claim ${approved.status.toLowerCase()}`);
    else if (ready) tick("adm4", `${s.facts.payer}: pre-authorisation form ready`);
    else hint("adm4", `${s.facts.payer}: no approval on record yet`);
  }
  if (header.caseType === "Elective") na("adm5", "Elective case");

  // 2. Preparation
  if (signed("preop")) tick("pre1", `Signed by ${signed("preop").by}`);
  else hint("pre1", "Ticks itself when the surgeon signs the pre-operative assessment");
  if (s.booking?.fitness === "Fit") tick("pre3", `Recorded fit on OT booking ${s.booking.booking_no ?? ""}`.trim());
  else if (s.booking?.fitness === "Unfit") hint("pre3", "The OT booking records the patient as UNFIT for anaesthesia");
  if (s.labs.length) {
    const ready = s.labs.filter((l) => /ready|uploaded|completed/i.test(l.report_status)).length;
    hint("pre4", `${ready} of ${s.labs.length} lab report(s) of this admission are ready`);
  }

  // 3. Consents and allergies
  const roleItems: [OtConsentRole, string][] = [["surgery", "con1"], ["anaesthesia", "con2"], ["blood", "con3"], ["high-risk", "con4"]];
  for (const [role, item] of roleItems) {
    const mine = s.consents.filter((c) => c.roles.includes(role));
    const done = mine.find((c) => c.status === "Signed");
    if (done) tick(item, `Signed by ${done.signerName ?? s.facts.name}, ${stamp(done.signedAt!)} (${done.language})`);
    else if (mine.length) hint(item, `${mine[0].formTitle}: made, not signed yet`);
    else if (role === "high-risk" && ![...s.roles.values()].some((r) => r.includes("high-risk"))) hint(item, "No high-risk consent form in the consent master yet");
  }
  if (s.facts.allergyStatus) tick("con5", s.facts.allergyStatus === "Has allergies" ? `Allergic: ${s.facts.allergies}` : s.facts.allergyStatus);
  else hint("con5", s.facts.allergies ? `Patient record lists: ${s.facts.allergies}. Confirm and record it on the admission` : "Allergies have not been asked on this admission");

  // 11. Final documentation
  if (signed("opnote")) tick("fin1", `Signed by ${signed("opnote").by}`);
  if (signed("anaesthesia")) tick("fin2", `Signed by ${signed("anaesthesia").by}`);
  const counted = ["sou2", "sou3", "sou4"].every((id) => checkOf({ entries: file.entries as OtFileDTO["entries"], auto }, id).done);
  if (counted) tick("fin4", "Instrument, sponge and needle counts ticked at sign out");
  const consentsIn = (["surgery", "anaesthesia"] as const).every((r) => s.consents.some((c) => c.roles.includes(r) && c.status === "Signed"));
  if (consentsIn && signed("preop") && signed("anaesthesia") && signed("opnote")) tick("fin8", "Consents and the doctors' sheets are signed");

  return { auto, hints };
}

const headerOf = (file: OtFileRow) => file.header as unknown as OtCaseHeader;

async function detail(file: OtFileRow, actor: Session): Promise<OtFileDTO> {
  const patientId = file.patient_id;
  const [admission, patient, booking, vitals, requests, preauth, claims, labs, diagnoses, roles] = await Promise.all([
    ipdRepo.getRow(file.admission_id),
    patientId != null ? patientsRepo.getRow(patientId) : Promise.resolve(null),
    file.booking_id != null ? otRepo.getRow(file.booking_id) : Promise.resolve(null),
    ipdVitalsRepo.listRows(scopeToHospital({ unpaged: true, filters: [{ column: "admission_id", op: "eq", value: file.admission_id }] }, actor)),
    patientId != null ? signatureRequestsRepo.listRows(byPatient(patientId, actor)) : Promise.resolve({ rows: [] }),
    patientId != null ? preauthFormsRepo.listRows(byPatient(patientId, actor)) : Promise.resolve({ rows: [] }),
    patientId != null ? tpaClaimsRepo.listRows(byPatient(patientId, actor)) : Promise.resolve({ rows: [] }),
    patientId != null ? labRepo.listRows(byPatient(patientId, actor)) : Promise.resolve({ rows: [] }),
    patientId != null ? patientDiagnosesRepo.listRows(byPatient(patientId, actor)) : Promise.resolve({ rows: [] }),
    templateRoles(actor),
  ]);
  const facts = patientFacts(file, admission as IpdAdmissionRow | null, patient as PatientRow | null, diagnoses.rows as PatientDiagnosisRow[]);
  const consents = consentsOf(file, facts.admissionDate, requests.rows as SignatureRequestRow[], roles);
  const header = headerOf(file);
  const { auto, hints } = autoFill(file, header, {
    facts, patient: patient as PatientRow | null, booking: booking as OtScheduleRow | null,
    vitals: (vitals.rows as IpdVitalRow[]).slice().sort((a, b) => b.recorded_at.localeCompare(a.recorded_at)),
    consents, roles, preauth: preauth.rows as PreauthFormRow[], claims: claims.rows as TpaClaimRow[],
    labs: (labs.rows as LabTestRow[]).filter((l) => !facts.admissionDate || (l.test_date ? isoDate(l.test_date) >= facts.admissionDate : true)),
  });
  return {
    ...summary(file, consents),
    patientId, bookingId: file.booking_id ?? null, bookingNo: (booking as OtScheduleRow | null)?.booking_no ?? "",
    header, patient: facts, entries: (file.entries ?? {}) as OtFileDTO["entries"], auto, hints, signoffs: file.signoffs ?? {}, consents,
  };
}

function summary(file: OtFileRow, consents: OtConsentRef[]): OtFileSummaryDTO {
  const header = headerOf(file);
  const signedConsent = (r: OtConsentRole) => consents.some((c) => c.roles.includes(r) && c.status === "Signed");
  const done: Record<OtSheetId, boolean> = {
    checklist: sheetLocked(file.signoffs ?? {}, "checklist"),
    preop: sheetLocked(file.signoffs ?? {}, "preop"),
    "consent-surgery": signedConsent("surgery"),
    "consent-anaesthesia": signedConsent("anaesthesia"),
    anaesthesia: sheetLocked(file.signoffs ?? {}, "anaesthesia"),
    opnote: sheetLocked(file.signoffs ?? {}, "opnote"),
  };
  return {
    id: file.id, fileNo: fileNo(file.id), admissionId: file.admission_id, patientName: file.patient_name, uhid: file.uhid, ipdNo: file.ipd_no, ward: file.ward,
    procedure: header.procedure, surgeryDate: header.surgeryDate, surgeon: header.surgeon, caseType: header.caseType,
    completed: OT_SHEETS.filter((s) => done[s]), createdBy: file.created_by, createdAt: file.created_at,
  };
}

// ── Reading ──────────────────────────────────────────────────────────────────

/** Newest surgery first; `admissionId` narrows to one inpatient. */
export async function listOtFiles(actor: Session, options: { admissionId?: number; q?: string } = {}): Promise<OtFileSummaryDTO[]> {
  const filters = options.admissionId ? [{ column: "admission_id", op: "eq" as const, value: options.admissionId }] : [];
  const rows = (await otFilesRepo.listRows(scopeToHospital({ unpaged: true, filters }, actor))).rows as OtFileRow[];
  if (rows.length === 0) return [];
  const [requests, admissions, roles] = await Promise.all([
    signatureRequestsRepo.listRows(scopeToHospital({ unpaged: true }, actor)),
    ipdRepo.listRows(scopeToHospital({ unpaged: true }, actor)),
    templateRoles(actor),
  ]);
  const admitted = new Map((admissions.rows as IpdAdmissionRow[]).map((a) => [a.id, a.admission_date ? isoDate(a.admission_date) : ""]));
  const q = (options.q ?? "").trim().toLowerCase();
  return rows
    .map((f) => summary(f, consentsOf(f, admitted.get(f.admission_id) ?? "", requests.rows as SignatureRequestRow[], roles)))
    .filter((f) => !q || [f.patientName, f.uhid, f.ipdNo, f.procedure, f.surgeon, f.fileNo].some((v) => v.toLowerCase().includes(q)))
    .sort((a, b) => b.surgeryDate.localeCompare(a.surgeryDate) || b.id - a.id);
}

export async function getOtFile(id: number, actor: Session): Promise<OtFileDTO> {
  return detail(await ownedFile(id, actor), actor);
}

/** What the "new OT sheets" box offers: everyone admitted now, the doctors, and their theatre bookings. */
export async function otFileOptions(actor: Session): Promise<OtFileOptionsDTO> {
  const [admissions, doctors, bookings, patients] = await Promise.all([
    ipdRepo.listRows(scopeToHospital({ unpaged: true }, actor)),
    doctorsRepo.listRows(scopeToHospital({ unpaged: true }, actor)),
    otRepo.listRows(scopeToHospital({ unpaged: true }, actor)),
    patientsRepo.listRows(scopeToHospital({ unpaged: true }, actor)),
  ]);
  const code = new Map((patients.rows as PatientRow[]).map((p) => [p.id, p.patient_code]));
  const rows = admissions.rows as IpdAdmissionRow[];
  const patientIds = new Set(rows.map((a) => a.patient_id));
  return {
    admissions: rows
      .filter((a) => a.status !== "Discharged")
      .sort((a, b) => a.patient_name.localeCompare(b.patient_name))
      .map((a) => ({ id: a.id, patientId: a.patient_id, patientName: a.patient_name, uhid: code.get(a.patient_id ?? 0) ?? a.patient_code ?? "", ipdNo: a.admission_no ?? "", ward: a.ward, bed: a.bed, diagnosis: a.diagnosis ?? "", doctorId: a.doctor_id })),
    doctors: (doctors.rows as { id: number; name: string }[]).map((d) => ({ id: d.id, name: d.name })).sort((a, b) => a.name.localeCompare(b.name)),
    bookings: (bookings.rows as OtScheduleRow[])
      .filter((b) => b.status !== "Cancelled" && b.patient_id != null && patientIds.has(b.patient_id))
      .sort((a, b) => b.scheduled_date.localeCompare(a.scheduled_date))
      .map((b) => ({ id: b.id, bookingNo: b.booking_no ?? "", patientId: b.patient_id, surgery: b.surgery_name || b.procedure, date: b.scheduled_date, time: b.scheduled_time, theatre: b.ot_room, surgeonId: b.surgeon_id, anaesthetistId: b.anesthetist_id ?? null, caseType: b.case_type ?? "Elective" })),
  };
}

// ── Creating and case details ────────────────────────────────────────────────

const HEADER_TEXT = { procedure: 160, diagnosis: 300, siteSide: 80, otNo: 60, risks: 400 } as const;

async function doctorNamed(id: unknown, actor: Session, field: string): Promise<{ id: number; name: string } | null> {
  if (id == null || id === "") return null;
  const d = await doctorsRepo.getRow(Number(id));
  if (!d || (actor.hospitalId != null && d.hospital_id !== actor.hospitalId)) throw new ValidationError([{ field, message: "isn't a doctor at this hospital" }]);
  return { id: d.id, name: d.name };
}

/** The case details the request changes. */
async function parseHeader(body: Record<string, unknown>, actor: Session): Promise<Partial<OtCaseHeader>> {
  const out: Partial<OtCaseHeader> = {};
  for (const [key, max] of Object.entries(HEADER_TEXT) as [keyof typeof HEADER_TEXT, number][]) {
    if (!(key in body)) continue;
    const v = String(body[key] ?? "").trim();
    if (v.length > max) throw new ValidationError([{ field: key, message: `is too long (${max} characters at most)` }]);
    out[key] = v;
  }
  if ("caseType" in body) {
    if (!(OT_CASE_TYPES as readonly unknown[]).includes(body.caseType)) throw new ValidationError([{ field: "caseType", message: `must be ${OT_CASE_TYPES.join(" or ")}` }]);
    out.caseType = body.caseType as OtCaseHeader["caseType"];
  }
  if ("surgeryDate" in body) {
    const v = String(body.surgeryDate ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new ValidationError([{ field: "surgeryDate", message: "must be a date" }]);
    out.surgeryDate = v;
  }
  if ("surgeonId" in body) {
    const d = await doctorNamed(body.surgeonId, actor, "surgeonId");
    out.surgeonId = d?.id ?? null;
    out.surgeon = d?.name ?? "";
  }
  if ("anaesthetistId" in body) {
    const d = await doctorNamed(body.anaesthetistId, actor, "anaesthetistId");
    out.anaesthetistId = d?.id ?? null;
    out.anaesthetist = d?.name ?? "";
  }
  return out;
}

/** { admissionId, bookingId?, procedure, … } — open the sheets for one surgery of an inpatient. */
export async function createOtFile(input: unknown, actor: Session): Promise<OtFileDTO> {
  const body = (input ?? {}) as Record<string, unknown>;
  const hospitalId = requireHospitalId(actor);
  const admissionId = Number(body.admissionId);
  if (!Number.isInteger(admissionId) || admissionId <= 0) throw new ValidationError([{ field: "admissionId", message: "choose an inpatient" }]);
  const admission = (await ipdRepo.getRow(admissionId)) as IpdAdmissionRow | null;
  assertOwnedByHospital(admission, actor, "Admission");

  let booking: OtScheduleRow | null = null;
  if (body.bookingId != null && body.bookingId !== "") {
    booking = (await otRepo.getRow(Number(body.bookingId))) as OtScheduleRow | null;
    assertOwnedByHospital(booking, actor, "OT booking");
    if (booking!.patient_id !== admission!.patient_id) throw new ValidationError([{ field: "bookingId", message: "is another patient's booking" }]);
  }
  const given = await parseHeader(body, actor);
  const defaultSurgeon = given.surgeonId === undefined ? await doctorNamed(booking?.surgeon_id ?? admission!.doctor_id, actor, "surgeonId").catch(() => null) : null;
  const defaultAnaes = given.anaesthetistId === undefined && booking?.anesthetist_id ? await doctorNamed(booking.anesthetist_id, actor, "anaesthetistId").catch(() => null) : null;
  const header: OtCaseHeader = {
    procedure: booking ? booking.surgery_name || booking.procedure : "",
    diagnosis: admission!.diagnosis ?? "",
    siteSide: "",
    otNo: booking?.ot_room ?? "",
    caseType: (booking ? booking.case_type : admission!.admission_type) === "Emergency" ? "Emergency" : "Elective",
    surgeryDate: booking?.scheduled_date ?? localDate(),
    surgeonId: defaultSurgeon?.id ?? null,
    surgeon: defaultSurgeon?.name ?? "",
    anaesthetistId: defaultAnaes?.id ?? null,
    anaesthetist: defaultAnaes?.name ?? booking?.anesthetist ?? "",
    risks: "",
    ...Object.fromEntries(Object.entries(given).filter(([, v]) => v !== "" && v != null)),
  };
  if (header.procedure.length < 2) throw new ValidationError([{ field: "procedure", message: "name the planned procedure" }]);

  const patient = admission!.patient_id != null ? await patientsRepo.getRow(admission!.patient_id) : null;
  const row = await withKeyLocks([`ot-file-admission:${admissionId}`], async () => {
    if (booking) {
      const existing = (await otFilesRepo.listRows(scopeToHospital({ unpaged: true, filters: [{ column: "admission_id", op: "eq", value: admissionId }] }, actor))).rows as OtFileRow[];
      const same = existing.find((f) => f.booking_id === booking!.id);
      if (same) throw new ConflictError(`This booking already has its OT sheets (${fileNo(same.id)})`);
    }
    return otFilesRepo.create({
      hospital_id: hospitalId, admission_id: admissionId, patient_id: admission!.patient_id, patient_name: patient?.name ?? admission!.patient_name,
      uhid: patient?.patient_code ?? admission!.patient_code ?? "", ipd_no: admission!.admission_no ?? "", ward: admission!.ward ?? "",
      booking_id: booking?.id ?? null, header, entries: {}, signoffs: {}, created_by: actor.name, created_by_id: actor.userId,
    });
  });
  await audit(actor, "create", "ot-file", row.id, { admissionId, procedure: header.procedure });
  return detail(row as OtFileRow, actor);
}

/** Change the case details. Once anything is signed, only boxes still empty can be filled. */
export async function updateOtHeader(id: number, input: unknown, actor: Session): Promise<OtFileDTO> {
  await ownedFile(id, actor);
  const given = await parseHeader((input ?? {}) as Record<string, unknown>, actor);
  const updated = await withKeyLocks([lockKey(id)], async () => {
    const row = await ownedFile(id, actor);
    const header = headerOf(row);
    const changed = (Object.keys(given) as (keyof OtCaseHeader)[]).filter((k) => given[k] !== header[k]);
    if (changed.length === 0) return row;
    if (Object.keys(row.signoffs ?? {}).length > 0 && changed.some((k) => header[k] != null && header[k] !== "")) {
      throw new ConflictError("A sheet has been signed, so the case details it shows can't be changed. Reopen the signed sheets first");
    }
    const next = { ...header, ...given };
    if (next.procedure.length < 2) throw new ValidationError([{ field: "procedure", message: "name the planned procedure" }]);
    await audit(actor, "update", "ot-file", id, { header: Object.fromEntries(changed.map((k) => [k, given[k]])) });
    return (await otFilesRepo.update(id, { header: next })) as OtFileRow;
  });
  return detail(updated, actor);
}

// ── Filling the sheets ───────────────────────────────────────────────────────

/** { entries: { "preop:bp": "120/80", "checklist:adm1": { done: true }, "preop:pulse": null } } — null clears what was saved. */
export async function saveEntries(id: number, input: unknown, actor: Session): Promise<OtFileDTO> {
  await ownedFile(id, actor);
  const raw = (input as { entries?: unknown } | null)?.entries;
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || Object.keys(raw).length === 0) throw new BadRequestError("Send the boxes to save in `entries`");
  const parsed: [string, OtValue | null][] = Object.entries(raw as Record<string, unknown>).map(([key, v]) => {
    if (!CHECKS.has(key) && !FIELDS.has(key)) throw new ValidationError([{ field: key, message: "isn't a box on any OT sheet" }]);
    return [key, v === null ? null : parseValue(key, v)];
  });
  const updated = await withKeyLocks([lockKey(id)], async () => {
    const row = await ownedFile(id, actor);
    const entries = { ...(row.entries ?? {}) };
    const at = new Date().toISOString();
    const changed: Record<string, unknown> = {};
    for (const [key, v] of parsed) {
      if (sheetLocked(row.signoffs ?? {}, sheetOf(key))) throw new ConflictError("This sheet is signed and closed. Reopen it to change it");
      if (v === null) {
        if (!entries[key]) continue;
        delete entries[key];
      } else {
        if (entries[key] && JSON.stringify(entries[key].v) === JSON.stringify(v)) continue;
        entries[key] = { v, by: actor.name, role: actor.role, at };
      }
      changed[key] = v;
    }
    if (Object.keys(changed).length === 0) return row;
    const saved = (await otFilesRepo.update(id, { entries })) as OtFileRow;
    await audit(actor, "fill", "ot-file", id, { changed });
    return saved;
  });
  return detail(updated, actor);
}

// ── Signing and reopening ────────────────────────────────────────────────────

const DOCTOR_ROLES = ["Doctor", "Super Admin"];

function signoffDef(id: unknown) {
  const def = OT_SIGNOFFS.find((s) => s.id === id);
  if (!def) throw new ValidationError([{ field: "signoff", message: "isn't a signature on any OT sheet" }]);
  return def;
}

export async function signSheet(id: number, input: unknown, actor: Session): Promise<OtFileDTO> {
  await ownedFile(id, actor);
  const def = signoffDef((input as { signoff?: unknown } | null)?.signoff);
  if (def.doctorOnly && !DOCTOR_ROLES.includes(actor.role)) throw new ForbiddenError(`Only a doctor can sign as ${def.label}`);
  const updated = await withKeyLocks([lockKey(id)], async () => {
    const row = await ownedFile(id, actor);
    const signoffs = { ...(row.signoffs ?? {}) };
    if (signoffs[def.id]) throw new ConflictError(`${def.label} has already signed (${signoffs[def.id].by})`);
    if (def.sheet !== "checklist" && !Object.keys(row.entries ?? {}).some((k) => sheetOf(k) === def.sheet)) {
      throw new ConflictError("Nothing has been filled on this sheet yet");
    }
    const at = new Date().toISOString();
    signoffs[def.id] = { by: actor.name, byId: actor.userId, role: actor.role, at };
    const patch: Record<string, unknown> = { signoffs };
    if (sheetLocked(signoffs, def.sheet)) {
      // Write what the system had filled onto the sheet, so a closed sheet no longer follows the records.
      const { auto } = await detail({ ...row, signoffs }, actor);
      const entries = { ...(row.entries ?? {}) };
      for (const [key, a] of Object.entries(auto)) if (sheetOf(key) === def.sheet && !entries[key]) entries[key] = { v: a.v, by: a.source, role: "System", at, auto: true };
      patch.entries = entries;
    }
    return (await otFilesRepo.update(id, patch)) as OtFileRow;
  });
  await audit(actor, "sign", "ot-file", id, { signoff: def.id });
  return detail(updated, actor);
}

/** { signoff, reason } — take back a signature (your own, or any as Super Admin). */
export async function reopenSheet(id: number, input: unknown, actor: Session): Promise<OtFileDTO> {
  await ownedFile(id, actor);
  const body = (input ?? {}) as { signoff?: unknown; reason?: unknown };
  const def = signoffDef(body.signoff);
  const reason = String(body.reason ?? "").trim().slice(0, 300);
  if (reason.length < 3) throw new ValidationError([{ field: "reason", message: "say why it is being reopened" }]);
  const updated = await withKeyLocks([lockKey(id)], async () => {
    const row = await ownedFile(id, actor);
    const signoffs = { ...(row.signoffs ?? {}) };
    const current = signoffs[def.id];
    if (!current) throw new ConflictError("There is no signature to take back");
    if (current.byId !== actor.userId && actor.role !== "Super Admin") throw new ForbiddenError(`Only ${current.by} or a Super Admin can take this signature back`);
    delete signoffs[def.id];
    const entries = Object.fromEntries(Object.entries(row.entries ?? {}).filter(([key, e]) => !(sheetOf(key) === def.sheet && e.auto)));
    await audit(actor, "reopen", "ot-file", id, { signoff: def.id, reason, signedBy: current.by, signedAt: current.at });
    return (await otFilesRepo.update(id, { signoffs, entries })) as OtFileRow;
  });
  return detail(updated, actor);
}

/** A file opened by mistake can be removed while it is still blank. */
export async function deleteOtFile(id: number, actor: Session): Promise<void> {
  await ownedFile(id, actor);
  await withKeyLocks([lockKey(id)], async () => {
    const row = await ownedFile(id, actor);
    if (row.created_by_id !== actor.userId && actor.role !== "Super Admin") throw new ForbiddenError(`Only ${row.created_by} or a Super Admin can remove these sheets`);
    const consents = row.patient_id != null ? ((await signatureRequestsRepo.listRows(byPatient(row.patient_id, actor))).rows as SignatureRequestRow[]) : [];
    if (Object.keys(row.entries ?? {}).length || Object.keys(row.signoffs ?? {}).length || consents.some((c) => c.ot_file_id === id)) {
      throw new ConflictError("These sheets already have entries or consents, so they are part of the patient's record");
    }
    await otFilesRepo.remove(id);
  });
  await audit(actor, "delete", "ot-file", id);
}

/** { template, language, includeEnglish } — make a consent from the master, worded for this surgery. */
export async function makeOtConsent(id: number, input: unknown, actor: Session): Promise<OtFileDTO> {
  const file = await ownedFile(id, actor);
  if (file.patient_id == null) throw new ConflictError("This admission has no patient record to make a consent for");
  const header = headerOf(file);
  await makeConsent(file.patient_id, input, actor, {
    fileId: file.id,
    vars: { uhid: file.uhid, ipdNo: file.ipd_no, diagnosis: header.diagnosis, surgeryName: header.procedure, surgeon: header.surgeon, anaesthetist: header.anaesthetist, risks: header.risks },
  });
  return detail(file, actor);
}
