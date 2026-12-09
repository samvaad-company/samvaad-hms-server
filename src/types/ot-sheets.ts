/**
 * The operation-theatre sheets, as pure data: the hospital's paper forms (OT patient checklist OT-CHK-001, pre-operative
 * assessment, anaesthesia record, operative notes) and the places the two consent forms sit. The server checks what is
 * saved against these definitions, the screens draw their forms from them and the printed sheets follow the same order.
 * Consent wording is NOT here: it comes from the consent templates in the masters.
 */

export const OT_STAGES = [
  { id: "before", label: "Before surgery" },
  { id: "during", label: "During surgery" },
  { id: "after", label: "After surgery" },
] as const;
export type OtStage = (typeof OT_STAGES)[number]["id"];

export const OT_SHEETS = ["checklist", "preop", "consent-surgery", "consent-anaesthesia", "anaesthesia", "opnote"] as const;
export type OtSheetId = (typeof OT_SHEETS)[number];

export const OT_SHEET_TITLE: Record<OtSheetId, string> = {
  checklist: "OT patient checklist",
  preop: "Pre-operative assessment",
  "consent-surgery": "OT (surgery) consent",
  "consent-anaesthesia": "Anaesthesia consent",
  anaesthesia: "Anaesthesia record",
  opnote: "Operative notes",
};

/** Which sheets are listed under each stage (the checklist shows only that stage's parts). */
export const OT_STAGE_SHEETS: Record<OtStage, OtSheetId[]> = {
  before: ["checklist", "preop", "consent-surgery", "consent-anaesthesia"],
  during: ["checklist", "anaesthesia"],
  after: ["checklist", "opnote"],
};

// ── Consents ─────────────────────────────────────────────────────────────────

/** What a consent template counts as in the OT checklist. Set on the template in the consent master. */
export const OT_CONSENT_ROLES = ["surgery", "anaesthesia", "blood", "high-risk"] as const;
export type OtConsentRole = (typeof OT_CONSENT_ROLES)[number];
export const OT_CONSENT_ROLE_LABEL: Record<OtConsentRole, string> = {
  surgery: "Surgery / procedure consent",
  anaesthesia: "Anaesthesia consent",
  blood: "Blood consent",
  "high-risk": "High-risk consent",
};
/** Built-in forms that also count. */
export const BUILT_IN_OT_ROLES: Record<string, OtConsentRole[]> = {
  "surgery-consent": ["surgery", "anaesthesia"],
  "transfusion-consent": ["blood"],
};

// ── Fields ───────────────────────────────────────────────────────────────────

export type OtFieldType = "text" | "textarea" | "date" | "time" | "choice" | "multi" | "tick" | "chart";

export interface OtField {
  id: string;
  label: string;
  type: OtFieldType;
  options?: readonly string[];
  /** Shown small after the box: "ml", "hrs". */
  unit?: string;
  /** Takes the full row on screen. */
  wide?: boolean;
}

export interface OtFieldGroup { id: string; title: string; fields: OtField[] }

const t = (id: string, label: string, more: Partial<OtField> = {}): OtField => ({ id, label, type: "text", ...more });
const area = (id: string, label: string): OtField => ({ id, label, type: "textarea", wide: true });
const choice = (id: string, label: string, options: readonly string[], more: Partial<OtField> = {}): OtField => ({ id, label, type: "choice", options, ...more });
const multi = (id: string, label: string, options: readonly string[], more: Partial<OtField> = {}): OtField => ({ id, label, type: "multi", options, wide: true, ...more });
const tick = (id: string, label: string): OtField => ({ id, label, type: "tick" });
const YN = ["Yes", "No"] as const;

export const PREOP_GROUPS: OtFieldGroup[] = [
  { id: "when", title: "To be filled by the operating surgeon", fields: [
    { id: "date", label: "Date", type: "date" }, { id: "time", label: "Time", type: "time" },
  ] },
  { id: "clinical", title: "Assessment", fields: [area("complaints", "Chief complaints at present"), area("examination", "Examination")] },
  { id: "vitals", title: "Vitals", fields: [t("bp", "BP", { unit: "mmHg" }), t("pulse", "Pulse", { unit: "/min" }), t("spo2", "SpO₂", { unit: "%" }), t("rr", "RR", { unit: "/min" })] },
  { id: "plan", title: "Plan", fields: [
    area("skin", "Local skin condition"), area("diagnosis", "Provisional diagnosis"), area("plan", "Treatment plan"), area("implant", "Implant details"),
    choice("anaesthesia", "Type of anaesthesia", ["SA", "GA", "Regional block", "LA"], { wide: true }),
    { id: "shiftAt", label: "Patient to be shifted to OT at", type: "time" },
  ] },
];

export const ANAESTHESIA_GROUPS: OtFieldGroup[] = [
  { id: "start", title: "Before induction", fields: [
    { id: "date", label: "Date", type: "date" }, choice("pac", "PAC review", YN), t("premed", "Premedication"),
    multi("analgesic", "Analgesic", ["Diclofenac", "Tramadol", "PCM"]), t("antibiotic", "Antibiotic"),
    tick("machineCheck", "Machine check OK"), tick("ventilatorCheck", "Ventilator check OK"),
  ] },
  { id: "ga", title: "General anaesthesia", fields: [
    multi("gaSteps", "Done", ["Pre-oxygenation", "Face mask", "Airway", "L.Scopy", "VL", "Xylocaine spray", "Non-traumatic", "Air entry R-L equal", "Rapid sequence"]),
    t("etSize", "ET size"), choice("cuff", "Cuff", YN), t("packingOn", "Packing on"), t("packingOff", "Packing off"),
    t("aid", "Aid"), t("cormack", "Cormack-Lehane grade"), t("difficulty", "Difficulty grade"),
    multi("sga", "Supraglottic airway", ["LMA", "i-Gel", "RT", "DLT", "TT"]), t("sgaNo", "Supraglottic airway no."), t("airwayOther", "Other"),
  ] },
  { id: "position", title: "Position", fields: [
    multi("position", "Position", ["Supine", "Prone", "Lateral", "Lithotomy", "Head low", "Head up"]),
    tick("eyesTaped", "Eyes taped shut"), tick("padded", "Pressure points padded"),
  ] },
  { id: "monitoring", title: "Monitoring", fields: [multi("monitoring", "Monitors attached", ["ECG", "NIBP", "SpO₂", "RR", "ETCO₂", "Airway pressure", "Agent", "PNS", "Temp"])] },
  { id: "chart", title: "Drugs, fluids and vitals over time", fields: [{ id: "chart", label: "Time chart", type: "chart", wide: true }] },
  { id: "totals", title: "Totals", fields: [
    t("totalPropofol", "Propofol / induction total"), t("totalSux", "Succinylcholine total"), t("totalAtracurium", "Atracurium total"), t("totalReversal", "Neostigmine + Glyco total"),
    t("totalRl", "IV fluids RL total"), t("totalDns", "DNS total"), t("totalGas", "O₂ + N₂O / Air"), choice("vapour", "Vapour", ["Iso", "Sevo", "Des", "Hal"]), t("vapourPct", "Vapour (%)"),
  ] },
  { id: "breathing", title: "Spontaneous breathing / ventilation", fields: [
    multi("ventMode", "Mode", ["Spontaneous", "CMV", "Assist control", "PCV", "PS"]), t("tv", "T.V.", { unit: "ml" }), t("pr", "Pr"), t("rate", "Rate", { unit: "/min" }), t("ie", "I : E"),
  ] },
  { id: "regional", title: "Regional anaesthesia", fields: [
    multi("raType", "Type", ["SA", "EA", "Block", "LA"]), t("block", "Block (which)"), t("needle", "Size of catheter / needle"),
    multi("raDrug", "Drug", ["Bupivacaine", "Lignocaine", "Ropivacaine", "Adrenaline", "Opioids"]), t("raDrugOther", "Other drug"),
    t("concentration", "Concentration"), t("volume", "Volume"), t("site", "Site"), choice("effect", "Effect", ["Satisfactory", "Unsatisfactory"]), t("supplement", "Supplement"),
  ] },
  { id: "postop", title: "After surgery: condition", fields: [
    choice("shiftTo", "Shifting to", ["Ward", "HDU", "ICU"]), t("consciousness", "Consciousness (responds to)"), choice("respondsPain", "Responds to pain", YN),
    t("headHolding", "Head holding"), t("rs", "RS"), t("hr", "HR"), t("cvs", "CVS"), t("bp", "BP"), t("spo2", "SpO₂"), choice("emesis", "Emesis", YN), choice("rigors", "Rigors", YN),
  ] },
  { id: "orders", title: "After surgery: orders", fields: [
    t("nbm", "NBM", { unit: "hrs" }), t("ivFluid", "IV fluid", { unit: "ml / hrs" }), t("o2Litre", "O₂", { unit: "litre" }), t("o2Hours", "O₂ for", { unit: "hrs" }),
    choice("headPosition", "Position", ["Head up", "Supine", "Head low"]),
  ] },
  { id: "io", title: "Input and output", fields: [
    t("inIv", "Input: IV"), t("inIrrigation", "Input: irrigation"), t("outUop", "Output: UOP"), t("outMop", "Output: MOP"), t("outSuction", "Output: suction"), t("bloodLoss", "Blood loss"),
  ] },
  { id: "who", title: "Anaesthesiologist", fields: [t("anaesthesiologist", "Name of anaesthesiologist", { wide: true })] },
];

/** The rows of the anaesthesia time chart; one column per time. */
export const CHART_ROWS = [
  { id: "time", label: "Time" },
  { id: "propofol", label: "Propofol" },
  { id: "sux", label: "Succinylcholine" },
  { id: "atracurium", label: "Atracurium" },
  { id: "reversal", label: "Neostigmine + Glyco" },
  { id: "rl", label: "IV fluids RL" },
  { id: "dns", label: "DNS" },
  { id: "gas", label: "O₂ + N₂O / Air" },
  { id: "vapour", label: "Vapour (%)" },
  { id: "sbp", label: "BP systolic" },
  { id: "dbp", label: "BP diastolic" },
  { id: "hr", label: "HR" },
  { id: "spo2", label: "SpO₂" },
  { id: "etco2", label: "ETCO₂" },
  { id: "event", label: "Event" },
] as const;
export const CHART_EVENTS = ["", "Incision", "Closure"] as const;
export const CHART_MAX_COLUMNS = 24;
export type OtChartColumn = Partial<Record<(typeof CHART_ROWS)[number]["id"], string>>;

export const OPNOTE_GROUPS: OtFieldGroup[] = [
  { id: "operation", title: "Operation", fields: [
    { id: "date", label: "Date of operation", type: "date" }, { id: "start", label: "Start time", type: "time" }, { id: "end", label: "End time", type: "time" },
    t("surgery", "Surgery", { wide: true }), t("doctor", "Doctor's name", { wide: true }),
  ] },
  { id: "notes", title: "Notes", fields: [area("details", "Details"), area("condition", "Post-operative condition"), area("orders", "Post-operative orders")] },
];

export const SHEET_GROUPS: Partial<Record<OtSheetId, OtFieldGroup[]>> = { preop: PREOP_GROUPS, anaesthesia: ANAESTHESIA_GROUPS, opnote: OPNOTE_GROUPS };

// ── The checklist (OT-CHK-001) ───────────────────────────────────────────────

export interface OtCheckItem { id: string; label: string }
export interface OtCheckSection { id: string; number: number; title: string; stage: OtStage; items: OtCheckItem[]; extra?: OtField[] }

const items = (prefix: string, labels: string[]): OtCheckItem[] => labels.map((label, i) => ({ id: `${prefix}${i + 1}`, label }));
const transfer = (prefix: string, from: string, to: string): OtField[] => [
  t(`${prefix}By`, from), t(`${prefix}Received`, to), t(`${prefix}At`, "Date / time"),
  t(`${prefix}Bp`, "BP"), t(`${prefix}Pr`, "PR"), t(`${prefix}Rr`, "RR"), t(`${prefix}Spo2`, "SpO₂"), t(`${prefix}Temp`, "Temp"),
];

export const CHECKLIST_SECTIONS: OtCheckSection[] = [
  { id: "admission", number: 1, title: "Patient admission", stage: "before", items: items("adm", [
    "Patient identity & IPD no. verified", "Diagnosis & planned procedure confirmed", "Elective / Emergency status documented", "Insurance/TPA process initiated/approval checked",
    "Emergency case → indication & necessary financial/administrative documentation completed as per hospital policy",
  ]) },
  { id: "preparation", number: 2, title: "Pre-operative preparation", stage: "before", items: items("pre", [
    "Pre-operative assessment completed", "Physician fitness obtained, if indicated", "Anaesthesia assessment/fitness completed", "Required investigations/reports checked", "NBM/NPO order given",
    "IV line secured & fluids started as ordered", "Antibiotic prophylaxis ordered/given as indicated", "Required blood/blood products arranged, if needed", "Other pre-operative medicines given",
  ]) },
  { id: "consent", number: 3, title: "Consent & site", stage: "before", items: items("con", [
    "Surgical/procedure consent taken", "Anaesthesia consent taken", "Blood consent, if applicable", "High-risk consent, if applicable", "Allergy history checked",
    "Operative site/side confirmed & marked where applicable", "Part preparation completed",
  ]) },
  { id: "theatre", number: 4, title: "OT preparation", stage: "before", items: items("otp", [
    "Surgeon informed", "Anaesthetist informed", "OT staff/technician informed", "OT & OT table ready", "Anaesthesia machine checked", "Oxygen & suction checked",
    "Required instruments/sterile sets checked", "Special equipment/implant available", "Emergency trolley & defibrillator checked", "Any missing equipment immediately informed/documented",
  ]) },
  { id: "toOt", number: 5, title: "Ward → OT transfer", stage: "before", items: items("tro", [
    "Pre-transfer vitals recorded", "Patient identity & procedure reconfirmed", "File/reports/consents sent with patient", "IV line/drains/catheter secured", "NBM status confirmed",
  ]), extra: transfer("toOt", "Transferred by", "Received by OT") },
  { id: "signIn", number: 6, title: "Before anaesthesia — Sign in", stage: "during", items: items("sin", [
    "Patient identity confirmed", "Procedure/site confirmed", "Consent confirmed", "Allergy confirmed", "Anaesthesia safety check completed", "Pulse oximeter functioning",
    "Difficult airway/aspiration risk assessed", "Blood availability checked if required",
  ]) },
  { id: "timeOut", number: 7, title: "Before incision — Time out", stage: "during", items: items("tmo", [
    "Patient identity confirmed", "Procedure & site confirmed", "Team members confirmed", "Antibiotic prophylaxis checked", "Imaging available if required",
    "Expected blood loss/critical concerns discussed", "Instruments/equipment ready",
  ]) },
  { id: "surgery", number: 8, title: "During surgery", stage: "during", items: items("dur", [
    "Intra-operative monitoring as per anaesthesia/hospital protocol", "Vitals documented at required intervals", "Medicines/doses documented", "IV fluids/blood products documented",
    "Blood loss documented", "Urine output documented if applicable", "Any complication/adverse event documented", "Any additional procedure/intervention documented",
  ]) },
  { id: "signOut", number: 9, title: "After surgery — Sign out", stage: "after", items: items("sou", [
    "Procedure confirmed", "Instrument count correct", "Sponge/gauze count correct", "Needle count correct", "Specimen labelled & sent, if applicable",
    "Drain/implant documented, if applicable", "Post-operative orders completed", "Post-operative destination confirmed",
  ]) },
  { id: "fromOt", number: 10, title: "OT → ICU/Ward transfer", stage: "after", items: items("tfo", [
    "Post-operative vitals recorded", "Airway/O₂ requirement checked", "IV lines/drains/catheter secured", "Dressing/wound checked", "Post-operative medications/orders communicated",
    "Condition at transfer documented",
  ]), extra: transfer("fromOt", "Shifted by", "Received by") },
  { id: "final", number: 11, title: "Final documentation", stage: "after", items: items("fin", [
    "Operation note completed", "Anaesthesia record completed", "Medication/fluid/blood record completed", "Count documented", "Specimen documentation completed",
    "Complication documented, if any", "OT register completed", "Required signatures completed", "Used instruments sent for sterilization", "OT cleaned/disinfected",
  ]) },
];

export const CHECKLIST_DOC = "Document No.: OT-CHK-001 | Version: 01";

// ── Signatures on the sheets ─────────────────────────────────────────────────

export interface OtSignoffDef { id: string; label: string; sheet: OtSheetId; doctorOnly: boolean }
export const OT_SIGNOFFS: OtSignoffDef[] = [
  { id: "preop", label: "Surgeon", sheet: "preop", doctorOnly: true },
  { id: "anaesthesia", label: "Anaesthesiologist", sheet: "anaesthesia", doctorOnly: true },
  { id: "opnote", label: "Operating doctor", sheet: "opnote", doctorOnly: true },
  { id: "checklist:nurse", label: "OT Nurse", sheet: "checklist", doctorOnly: false },
  { id: "checklist:anaesthetist", label: "Anaesthetist", sheet: "checklist", doctorOnly: true },
  { id: "checklist:surgeon", label: "Surgeon", sheet: "checklist", doctorOnly: true },
  { id: "checklist:incharge", label: "OT In-charge", sheet: "checklist", doctorOnly: false },
];

// ── What the server sends ────────────────────────────────────────────────────

export interface OtCheckValue { done: boolean; na?: boolean; remarks?: string }
export type OtValue = string | boolean | string[] | OtChartColumn[] | OtCheckValue;

/** One saved box: what is in it, who put it there and when. */
export interface OtEntry { v: OtValue; by: string; role: string; at: string; auto?: boolean }
/** Filled in by the system from the hospital's records; `source` says from where. */
export interface OtAuto { v: OtValue; source: string }

export interface OtSignature { by: string; byId: number; role: string; at: string }

export const OT_CASE_TYPES = ["Elective", "Emergency"] as const;

/** The case details printed on top of every sheet. */
export interface OtCaseHeader {
  procedure: string;
  diagnosis: string;
  siteSide: string;
  otNo: string;
  caseType: (typeof OT_CASE_TYPES)[number];
  surgeryDate: string;
  surgeonId: number | null;
  surgeon: string;
  anaesthetistId: number | null;
  anaesthetist: string;
  /** Possible risks explained to the family; printed in the consent wording. */
  risks: string;
}

export interface OtPatientFacts {
  name: string;
  uhid: string;
  ipdNo: string;
  age: number | null;
  sex: string;
  address: string;
  phone: string;
  bloodGroup: string;
  language: string;
  ward: string;
  bed: string;
  admissionDate: string;
  admittingDoctor: string;
  admissionStatus: string;
  payer: string;
  /** "" (not asked) | "No known allergies" | "Has allergies" */
  allergyStatus: string;
  allergies: string;
  /** Long-standing illnesses and history lines from the patient record. */
  illnesses: string[];
}

export interface OtFileSummaryDTO {
  id: number;
  fileNo: string;
  admissionId: number;
  patientName: string;
  uhid: string;
  ipdNo: string;
  ward: string;
  procedure: string;
  surgeryDate: string;
  surgeon: string;
  caseType: string;
  /** Sheet ids that are signed / completed. */
  completed: OtSheetId[];
  createdBy: string;
  createdAt: string;
}

export interface OtConsentRef {
  id: number;
  roles: OtConsentRole[];
  templateKey: string;
  formTitle: string;
  language: string;
  status: string;
  signerName: string | null;
  signedAt: string | null;
}

export interface OtFileDTO extends OtFileSummaryDTO {
  patientId: number | null;
  bookingId: number | null;
  bookingNo: string;
  header: OtCaseHeader;
  patient: OtPatientFacts;
  entries: Record<string, OtEntry>;
  auto: Record<string, OtAuto>;
  /** Short notes that help a person decide, without ticking anything. */
  hints: Record<string, string>;
  signoffs: Record<string, OtSignature>;
  consents: OtConsentRef[];
}

export interface OtFileOptionsDTO {
  admissions: { id: number; patientName: string; uhid: string; ipdNo: string; ward: string; bed: string; diagnosis: string; doctorId: number | null; patientId: number | null }[];
  doctors: { id: number; name: string }[];
  bookings: { id: number; bookingNo: string; patientId: number | null; surgery: string; date: string; time: string; theatre: string; surgeonId: number | null; anaesthetistId: number | null; caseType: string }[];
}

// ── Helpers shared by screens and print ──────────────────────────────────────

export const fieldKey = (sheet: string, field: string) => `${sheet}:${field}`;

/** What a box shows: what someone saved, else what the system knows. */
export function valueOf(file: Pick<OtFileDTO, "entries" | "auto">, key: string): OtValue | undefined {
  return file.entries[key]?.v ?? file.auto[key]?.v;
}

export function checkOf(file: Pick<OtFileDTO, "entries" | "auto">, itemId: string): OtCheckValue {
  const v = valueOf(file, fieldKey("checklist", itemId));
  return v && typeof v === "object" && !Array.isArray(v) ? v : { done: false };
}

export function stageProgress(file: Pick<OtFileDTO, "entries" | "auto">, stage: OtStage): { done: number; total: number } {
  const all = CHECKLIST_SECTIONS.filter((s) => s.stage === stage).flatMap((s) => s.items);
  return { done: all.filter((i) => { const c = checkOf(file, i.id); return c.done || c.na; }).length, total: all.length };
}

/** The checklist is closed once all four have signed it; the other sheets once their doctor has. */
export function sheetLocked(signoffs: Record<string, OtSignature>, sheet: OtSheetId): boolean {
  const needed = OT_SIGNOFFS.filter((s) => s.sheet === sheet);
  return needed.length > 0 && needed.every((s) => signoffs[s.id]);
}

/** Labels printed around the consent wording, in the language the consent was made in. */
export const OT_CONSENT_LABELS: Record<"English" | "Hindi" | "Gujarati", Record<
  "patientName" | "age" | "sex" | "male" | "female" | "uhid" | "ipdNo" | "date" | "address" | "diagnosis" | "surgery" | "surgeon" | "anaesthetist" |
  "relativeSign" | "name" | "relation" | "sign" | "day" | "time" | "anaesthetistName" | "patientRelative" | "mobile" | "ageSex" | "relationship", string>> = {
  English: {
    patientName: "Patient name", age: "Age", sex: "Sex", male: "Male", female: "Female", uhid: "UHID No.", ipdNo: "IPD No.", date: "Date", address: "Address", diagnosis: "Diagnosis",
    surgery: "Name of surgery", surgeon: "Surgeon / Physician Dr.", anaesthetist: "Anaesthesiologist Dr.", relativeSign: "Patient's relative / sign", name: "Name", relation: "Relation to patient",
    sign: "Sign", day: "Day", time: "Time", anaesthetistName: "Anaesthetist name", patientRelative: "Patient / Relative", mobile: "Mobile", ageSex: "Age / Sex", relationship: "Relationship with patient",
  },
  Hindi: {
    patientName: "मरीज़ का नाम", age: "उम्र", sex: "लिंग", male: "पुरुष", female: "महिला", uhid: "UHID No.", ipdNo: "IPD No.", date: "तारीख", address: "पता", diagnosis: "रोग का निदान",
    surgery: "ऑपरेशन का नाम", surgeon: "सर्जन / फिज़िशियन डॉ.", anaesthetist: "एनेस्थीसियोलॉजिस्ट डॉ.", relativeSign: "मरीज़ के रिश्तेदार / हस्ताक्षर", name: "नाम", relation: "मरीज़ से संबंध",
    sign: "हस्ताक्षर", day: "वार", time: "समय", anaesthetistName: "एनेस्थेटिस्ट का नाम", patientRelative: "मरीज़ / रिश्तेदार", mobile: "मोबाइल", ageSex: "उम्र / लिंग", relationship: "मरीज़ से संबंध",
  },
  Gujarati: {
    patientName: "દર્દીનું નામ", age: "ઉંમર", sex: "જાતિ", male: "પુરૂષ", female: "સ્ત્રી", uhid: "UHID No.", ipdNo: "IPD No.", date: "તારીખ", address: "સરનામું", diagnosis: "રોગનું નિદાન",
    surgery: "શસ્ત્રક્રિયાનું નામ", surgeon: "સર્જન / ફીજીશ્યન ડૉ.", anaesthetist: "એનેસ્થેશિયોલોજીસ્ટ ડૉ.", relativeSign: "દર્દીના સંબંધી / સહી", name: "નામ", relation: "દર્દી સાથેનો સંબંધ",
    sign: "સહી", day: "વાર", time: "સમય", anaesthetistName: "એનેસ્થેટીસ્ટનું નામ", patientRelative: "દર્દી / દર્દીના સંબંધી", mobile: "મોબા. નં.", ageSex: "ઉંમર / જાતિ", relationship: "દર્દી સાથેનો સંબંધ",
  },
};
