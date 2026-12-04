/** The discharge summary of one admission. Shared by the API server and the web app. */

/** The written parts, in the order they are printed. `required` ones must be filled before it can be finalised. */
export const SUMMARY_SECTIONS = [
  { key: "allergies", title: "Allergies", rows: 2, from: "records", required: true },
  { key: "provisionalDiagnosis", title: "Provisional diagnosis at time of admission", rows: 4, from: "records", required: false },
  { key: "finalDiagnosis", title: "Final diagnosis", rows: 5, from: "doctor", required: true },
  { key: "icdCodes", title: "ICD-10 code(s) for final diagnosis", rows: 4, from: "doctor", required: false },
  { key: "clinicalHistory", title: "Clinical history", rows: 6, from: "doctor", required: true },
  { key: "pastHistory", title: "Significant past medical / surgical / family history", rows: 3, from: "records", required: false },
  { key: "habits", title: "History of alcoholism, tobacco or substance, if any", rows: 2, from: "records", required: false },
  { key: "examination", title: "Examination findings on admission", rows: 11, from: "both", required: false },
  { key: "courseOfIllness", title: "Course of illness", rows: 10, from: "both", required: true },
  { key: "procedures", title: "Operation / procedure", rows: 2, from: "records", required: false },
  { key: "investigations", title: "Investigations and reports", rows: 6, from: "records", required: false },
  { key: "treatmentGiven", title: "Treatment given", rows: 6, from: "records", required: false },
  { key: "dischargeTreatment", title: "Treatment on discharge", rows: 8, from: "both", required: true },
  { key: "conditionOnDischarge", title: "Condition on discharge", rows: 4, from: "doctor", required: true },
  { key: "dischargeAdvice", title: "Advice on discharge", rows: 6, from: "doctor", required: true },
  { key: "dietAdvice", title: "Diet advice", rows: 4, from: "doctor", required: false },
  { key: "followUp", title: "Follow-up", rows: 2, from: "doctor", required: false },
  { key: "consultants", title: "Consultants involved", rows: 3, from: "records", required: false },
] as const;

export type SectionKey = (typeof SUMMARY_SECTIONS)[number]["key"];

/** The short fields around the sections. */
export const SUMMARY_EXTRAS = ["emergencyPhone", "consultantName", "consultantQualification", "consultantRegNo", "medicalOfficer", "declarationLanguage"] as const;
export type ExtraKey = (typeof SUMMARY_EXTRAS)[number];

export type SummaryContent = Record<SectionKey | ExtraKey, string>;

/** The patient and stay details printed at the top, taken from the records (and frozen when the summary is finalised). */
export interface SummaryFacts {
  patientName: string;
  age: number;
  gender: string;
  uhid: string;
  admissionNo: string;
  admittedOn: string;
  dischargedOn: string;
  ward: string;
  consultant: string;
  phone: string;
  address: string;
  bloodGroup: string;
  payer: string;
  policyNumber: string;
  admissionType: string;
  medicoLegal: boolean;
}

export interface DischargeSummaryDTO {
  admissionId: number;
  /** Whose prescriptions the discharge medicines can be fetched from. */
  patientId: number | null;
  facts: SummaryFacts;
  /** What the records suggest for each part, offered to fill empty ones. */
  suggested: SummaryContent;
  content: SummaryContent | null;
  status: "Not started" | "Draft" | "Final";
  version: number;
  finalisedBy: string | null;
  finalisedAt: string | null;
  canWrite: boolean;
  canReopen: boolean;
}

export interface DischargeSummaryListItem {
  admissionId: number;
  patientName: string;
  uhid: string;
  admissionNo: string;
  admittedOn: string;
  ward: string;
  doctor: string;
  admissionStatus: string;
  summaryStatus: "Not started" | "Draft" | "Final";
}
