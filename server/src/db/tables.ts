/**
 * Canonical table names + persisted row shapes.
 *
 * Columns use snake_case to match the Postgres schema exactly, so the
 * in-memory and Supabase adapters return identically-shaped rows. The
 * repository/mapper layer translates these rows into the camelCase DTOs the
 * frontend consumes.
 */
import { type Row } from "@/db/adapter";

import type { AutoKind, SigningFormType, SigningImage, SigningMark } from "@shared/types/signing";

export const TABLES = {
  users: "users",
  departments: "departments",
  doctors: "doctors",
  staff: "staff",
  patients: "patients",
  appointments: "appointments",
  opdVisits: "opd_visits",
  opdVitals: "opd_vitals",
  medicines: "medicines",
  prescriptions: "prescriptions",
  prescriptionItems: "prescription_items",
  prescriptionInk: "prescription_ink",
  dischargeSummaries: "discharge_summaries",
  nurseTasks: "nurse_tasks",
  nurseDailyItems: "nurse_daily_items",
  nurseDailyTicks: "nurse_daily_ticks",
  pharmacyItems: "pharmacy_items",
  labTests: "lab_tests",
  bills: "bills",
  wards: "wards",
  beds: "beds",
  ipdAdmissions: "ipd_admissions",
  otSchedules: "ot_schedules",
  otRooms: "ot_rooms",
  otEquipment: "ot_equipment",
  hospitals: "hospitals",
  radiologyCenters: "radiology_centers",
  hospitalRadiologyLinks: "hospital_radiology_links",
  labCenters: "lab_centers",
  hospitalLabLinks: "hospital_lab_links",
  platformBills: "platform_bills",
  rootAdmins: "root_admins",
  hospitalControls: "hospital_controls",
  hospitalSubscriptions: "hospital_subscriptions",
  hospitalPayments: "hospital_payments",
  auditLogs: "audit_logs",
  bloodDonors: "blood_donors",
  bloodUnits: "blood_units",
  bloodCrossmatches: "blood_crossmatches",
  bloodTransfusions: "blood_transfusions",
  mrdLocations: "mrd_locations",
  mrdFiles: "mrd_files",
  mrdFileRequests: "mrd_file_requests",
  mrdFileMovements: "mrd_file_movements",
  mrdRetentionPolicies: "mrd_retention_policies",
  mrdFolders: "mrd_folders",
  mrdCodingCases: "mrd_coding_cases",
  mrdDeficiencies: "mrd_deficiencies",
  mrdRegisterEntries: "mrd_register_entries",
  signatureRequests: "signature_requests",
  consentTemplates: "consent_templates",
  otFiles: "ot_files",
  cssdSterilizers: "cssd_sterilizers",
  cssdSets: "cssd_sets",
  cssdCycles: "cssd_cycles",
  cssdIssues: "cssd_issues",
  cssdSettings: "cssd_settings",
  hrLeaveTypes: "hr_leave_types",
  hrLeaveRequests: "hr_leave_requests",
  setupRecords: "setup_records",
  billItems: "bill_items",
  billPayouts: "bill_payouts",
  whatsappAccounts: "whatsapp_accounts",
  whatsappMessages: "whatsapp_messages",
  pharmacyBatches: "pharmacy_batches",
  supplierCredits: "supplier_credits",
  combinedBills: "combined_bills",
  ipdDischargeClearances: "ipd_discharge_clearances",
  pharmacyDispenses: "pharmacy_dispenses",
  pharmacyDispenseLines: "pharmacy_dispense_lines",
  pharmacyReturns: "pharmacy_returns",
  hrShifts: "hr_shifts",
  hrRoster: "hr_roster",
  hrSalaries: "hr_salaries",
  hrPayrollRuns: "hr_payroll_runs",
  hrPayslips: "hr_payslips",
  radiologyTests: "radiology_tests",
  ambulances: "ambulances",
  ambulanceCalls: "ambulance_calls",
  birthRecords: "birth_records",
  deathRecords: "death_records",
  tpas: "tpas",
  tpaClaims: "tpa_claims",
  enquiries: "enquiries",
  followups: "followups",
  financeIncomes: "finance_incomes",
  financeExpenses: "finance_expenses",
  inventoryItems: "inventory_items",
  inventoryIssues: "inventory_issues",
  tasks: "tasks",
  scribeNotes: "scribe_notes",
  documents: "documents",
  staffAttendance: "staff_attendance",
  ipdNotes: "ipd_notes",
  ipdMedications: "ipd_medications",
  ipdVitals: "ipd_vitals",
  ipdSheets: "ipd_sheets",
  patientVaccinations: "patient_vaccinations",
  ipdIo: "ipd_io",
  ipdIvLines: "ipd_iv_lines",
  ipdDoseLog: "ipd_dose_log",
  ipdNursingTasks: "ipd_nursing_tasks",
  ipdHandovers: "ipd_handovers",
  ipdAlertAcks: "ipd_alert_acks",
  ipdChecklistTemplates: "ipd_checklist_templates",
  ipdChecklists: "ipd_checklists",
  purchaseOrders: "purchase_orders",
  purchaseOrderItems: "purchase_order_items",
  pharmacySales: "pharmacy_sales",
  pharmacySaleItems: "pharmacy_sale_items",
  bedTransfers: "bed_transfers",
  prescriptionTemplates: "prescription_templates",
  doctorDiagnoses: "doctor_diagnoses",
  patientDiagnoses: "patient_diagnoses",
  savedNotes: "saved_notes",
  doctorDiseaseMedicines: "doctor_disease_medicines",
  patientUpdateRequests: "patient_update_requests",
  mobileRecords: "mobile_records",
  chatThreads: "chat_threads",
  chatMessages: "chat_messages",
  teamConversations: "team_conversations",
  teamMembers: "team_members",
  teamMessages: "team_messages",
  loyaltyAdjustments: "loyalty_adjustments",
  preauthForms: "preauth_forms",
  awarenessEvents: "awareness_events",
  awarenessReads: "awareness_reads",
  caseFileEntries: "case_file_entries",
  signatureAssets: "signature_assets",
  formSignings: "form_signings",
  reportTexts: "report_texts",
  notifications: "notifications",
  aiTokenUsage: "ai_token_usage",
  aiFeatureUsage: "ai_feature_usage",
  aiTokenLimits: "ai_token_limits",
  aiTokenGrants: "ai_token_grants",
  teleconsultBookings: "teleconsult_bookings",
  googleConnections: "google_connections",
  teleconsultPayments: "teleconsult_payments",
  hkTasks: "hk_tasks",
  hkLinenCategories: "hk_linen_categories",
  hkLinenMoves: "hk_linen_moves",
  dietTypes: "diet_types",
  dietOrders: "diet_orders",
  dietSheets: "diet_sheets",
  dietSheetLines: "diet_sheet_lines",
  canteenItems: "canteen_items",
  canteenSales: "canteen_sales",
  wasteCollections: "waste_collections",
  wasteDisposals: "waste_disposals",
  icEvents: "ic_events",
  handHygieneAudits: "hand_hygiene_audits",
  trainingProgress: "training_progress",
} as const;

export type TableName = (typeof TABLES)[keyof typeof TABLES];

// ─── Persisted row types (snake_case) ──────────────────────────────────────

export interface UserRow extends Row {
  id: number;
  /** Exactly one of hospital_id / radiology_center_id / lab_center_id is set — see chk_users_one_tenant. */
  hospital_id: number | null;
  radiology_center_id: number | null;
  lab_center_id: number | null;
  /** The staff record this login belongs to; lets the attendance app punch the right person. */
  staff_id?: number | null;
  name: string;
  email: string;
  password_hash: string;
  role: string;
  department_id: number | null;
  doctor_id: number | null;
  status: string;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DepartmentRow extends Row {
  id: number;
  hospital_id: number;
  name: string;
  head: string;
  extension: string;
  /** Setup → Masters: a short code, the clinical specialty, whether it sees patients, and whether it is in use. */
  code?: string | null;
  specialty?: string | null;
  clinical?: boolean | null;
  active?: boolean | null;
  created_at: string;
  updated_at: string;
}

export interface DoctorRow extends Row {
  id: number;
  hospital_id: number;
  name: string;
  specialty: string;
  department_id: number | null;
  department: string;
  phone: string;
  experience: string;
  patients_today: number;
  status: string;
  /** How many patients this doctor sees in one hour (must divide 60). Each gets 60 / this minutes. Default 2. */
  patients_per_hour?: number | null;
  /** The doctor takes video consultations (needs the hospital's tele-consult switch on as well). Default off. */
  video_enabled?: boolean;
  /** Weekly hours reserved for video consultations; outside them the doctor's hours are in-person only. */
  video_hours?: { day: string; start: string; end: string }[] | null;
  /** Uploaded certificates, by kind. `key` is the storage key and never leaves the server. */
  certificates?: Partial<Record<"registration" | "degree", { key: string; fileName: string; mimeType: string; uploadedBy: string; uploadedAt: string }>> | null;
  created_at: string;
  updated_at: string;
}

export interface StaffRow extends Row {
  id: number;
  hospital_id: number;
  name: string;
  role: string;
  department_id: number | null;
  department: string;
  phone: string;
  email: string;
  join_date: string;
  status: string;
  /** EMP-1001; older rows have none (the DTO derives one). */
  employee_no?: string;
  gender?: string;
  dob?: string | null;
  address?: string;
  qualification?: string;
  licence_no?: string;
  licence_expiry?: string | null;
  emergency_name?: string;
  emergency_phone?: string;
  created_at: string;
  updated_at: string;
}

export interface PatientRow extends Row {
  id: number;
  hospital_id: number;
  patient_code: string;
  name: string;
  age: number;
  gender: string;
  phone: string;
  email: string | null;
  blood_group: string | null;
  dob: string | null;
  reason: string;
  doctor_id: number | null;
  doctor: string;
  status: string;
  visit_date: string;
  visit_time: string;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  allergies: string | null;
  chronic_conditions: string | null;
  abha_id: string | null;
  emergency_name: string | null;
  emergency_relation: string | null;
  emergency_phone: string | null;
  insurer: string | null;
  policy_number: string | null;
  corporate: string | null;
  // Wider profile (all optional) — see services/patient-profile.ts
  age_months?: number | null;
  referral_source?: string | null;
  /** Names from Setup → Masters (patient categories, income groups, visit purposes). */
  patient_category?: string | null;
  income_group?: string | null;
  visit_purpose?: string | null;
  medico_legal?: boolean | null;
  is_temporary?: boolean | null;
  data_consent?: boolean | null;
  alternate_phone?: string | null;
  /** A fake patient for testing (set in the database only). The only effect: the mobile app may sign this account in with a fixed code (MOBILE_TEST_EMAILS). */
  is_test?: boolean | null;
  address_line2?: string | null;
  title?: string | null;
  guardian_name?: string | null;
  care_of?: string | null;
  anniversary?: string | null;
  marital_status?: string | null;
  religion?: string | null;
  language?: string | null;
  nationality?: string | null;
  education?: string | null;
  notes?: string | null;
  occupation?: string | null;
  employer?: string | null;
  designation?: string | null;
  work_phone?: string | null;
  privilege_card_no?: string | null;
  payers?: { type: string; name: string; policyNumber: string; validUntil: string | null }[] | null;
  identity_documents?: { type: string; last4: string; fingerprint: string }[] | null;
  /** What the doctor or the registration desk noted about the patient: allergies, addictions, remarks, how long. */
  history_items?: { type: string; text: string; since: string }[] | null;
  covid_details?: { vaccination: string | null; lastDose: string | null; /** Vaccinated, but the exact date of the last dose is not known. */ lastDoseUnknown?: boolean; infectedBefore: boolean } | null;
  created_at: string;
  updated_at: string;
}

export interface AppointmentRow extends Row {
  id: number;
  hospital_id: number;
  patient_id: number | null;
  patient_name: string;
  patient_age: number;
  doctor_id: number | null;
  doctor: string;
  appointment_date: string;
  appointment_time: string;
  type: string;
  reason: string;
  /** A visit purpose from Setup → Masters. */
  visit_purpose?: string | null;
  status: string;
  /** Tele-consult: the video link (Google Meet, or one pasted manually), once available. */
  video_url?: string | null;
  video_provider?: string | null;
  /** Tele-consult: why the Meet link couldn't be created automatically, if it failed. */
  meet_error?: string | null;
  /** Tele-consult: the access type the Meet room really has (OPEN | TRUSTED | RESTRICTED | calendar-default). */
  meet_access?: string | null;
  /** Tele-consult: set when the room doesn't have the requested access type (patients may be unable to join). */
  meet_warning?: string | null;
  /** Loyalty programme: who referred this patient, and whose family they are booked under (both optional). */
  referred_by_patient_id?: number | null;
  referred_by_name?: string | null;
  family_of_patient_id?: number | null;
  family_of_name?: string | null;
  family_relation?: string | null;
  /** Tele-consult: the Google Calendar event holding the room, so a reschedule can move it. */
  meet_event_id?: string | null;
  /** Length of the slot this appointment holds, in minutes (the doctor's slot length when it was booked). */
  slot_minutes?: number | null;
  /** How many times it has been moved to another time, and what it was before the last move. */
  reschedule_count?: number | null;
  rescheduled_from?: string | null;
  /** Tele-consult: fee charged (INR) and its payment state. */
  consult_amount?: number | null;
  payment_status?: string | null;
  booking_id?: number | null;
  /** Tele-consult: the gateway ids of the payment that bought this appointment (or the staff reference). */
  payment_id?: string | null;
  order_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface OpdVisitRow extends Row {
  id: number;
  hospital_id: number;
  token_number: string;
  /** Set when the visit was created by checking in a booked appointment. */
  appointment_id: number | null;
  patient_id: number | null;
  patient_name: string;
  patient_age: number;
  doctor_id: number | null;
  doctor: string;
  reason: string;
  priority: string;
  vitals_recorded: boolean;
  /** Vitals readings; null until recorded. */
  bp_systolic: number | null;
  bp_diastolic: number | null;
  pulse: number | null;
  temperature: number | null;
  spo2: number | null;
  wait_time: string;
  check_in_time: string;
  /** The exact instants of check-in and check-out, and the clock text for check-out ("" until the visit is completed). */
  check_in_at?: string | null;
  check_out_at?: string | null;
  check_out_time?: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface MedicineRow extends Row {
  id: number;
  hospital_id: number;
  name: string;
  generic: string;
  category: string;
  default_dosage: string;
  default_frequency: string;
  default_duration: string;
  unit: string;
  /** Imported drug directory: the product id, marketer, pack description and the printed MRP. */
  product_id?: string | null;
  manufacturer?: string | null;
  pack?: string | null;
  mrp?: number | null;
  /** The price set in Setup → Masters → Medicines; when set it is the price charged, otherwise the MRP. */
  price?: number | null;
  created_at: string;
  updated_at: string;
}

export interface PrescriptionRow extends Row {
  id: number;
  hospital_id: number;
  rx_number: string;
  patient_id: number | null;
  patient_name: string;
  patient_age: number;
  doctor_id: number | null;
  doctor: string;
  diagnosis: string;
  medicine_count: number;
  prescribed_date: string;
  status: string;
  /** The language the patient's copy is written in: English, Hindi or Gujarati. */
  language?: string | null;
  /** The clinical record written with the prescription (complaint, history, examination, advice); absent on older ones. */
  consultation?: Record<string, unknown> | null;
  /** Written with a pen on a tablet: the pages are in prescription_ink and there are no medicine lines. */
  handwritten?: boolean | null;
  created_at: string;
  updated_at: string;
}

/** The pen writing of a handwritten prescription: one transparent PNG (data URL) per page. */
export interface PrescriptionInkRow extends Row {
  id: number;
  hospital_id: number;
  prescription_id: number;
  paper: "letterhead" | "plain";
  pages: string[];
  created_at: string;
  updated_at: string;
}

export interface NurseTaskRow extends Row {
  id: number;
  hospital_id: number;
  title: string;
  details: string;
  patient_name: string;
  priority: "Normal" | "Urgent";
  due_on: string;
  /** User ids and names of the nurses it is given to. */
  nurse_ids: number[];
  nurse_names: string[];
  assigned_by: string;
  assigned_by_user: number;
  done_by?: string | null;
  done_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface NurseDailyItemRow extends Row {
  id: number;
  hospital_id: number;
  title: string;
  added_on: string;
  /** From this day it is no longer asked for. */
  removed_on?: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface NurseDailyTickRow extends Row {
  id: number;
  hospital_id: number;
  tick_date: string;
  user_id: number;
  nurse_name: string;
  item_id: number;
  done_at: string;
  created_at: string;
  updated_at: string;
}

export interface DischargeSummaryRow extends Row {
  id: number;
  hospital_id: number;
  admission_id: number;
  patient_id: number | null;
  status: "Draft" | "Final";
  /** The written parts (see types/discharge-summary). */
  content: Record<string, unknown>;
  /** The header details as they were when it was finalised; null while a draft. */
  facts?: Record<string, unknown> | null;
  version: number;
  updated_by?: string | null;
  finalised_by?: string | null;
  finalised_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface PrescriptionItemRow extends Row {
  id: number;
  prescription_id: number;
  medicine_id: number | null;
  medicine_name: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string | null;
  /** How many to dispense, e.g. "10 tablets". */
  quantity?: string | null;
  /** When to take it with meals: "Before Meal", "After Meal", "With Meal", "Empty Stomach" or "". */
  timing?: string | null;
  created_at: string;
}

export interface PharmacyItemRow extends Row {
  id: number;
  hospital_id: number;
  name: string;
  category: string;
  stock: number;
  min_stock: number;
  expiry_date: string;
  supplier: string;
  status: string;
  /** ₹ per unit the counter charges; remembered from the first price entered at dispensing when unset. */
  unit_price?: number | null;
  /** Who makes it and who supplies it (names from Setup → Masters), its HSN code, and whether it is a Schedule H1 drug. */
  manufacturer?: string | null;
  manufacturer_id?: number | null;
  supplier_id?: number | null;
  hsn?: string | null;
  is_h1?: boolean | null;
  created_at: string;
  updated_at: string;
}

/** A lot of one medicine in stock. The batches of an item add up to its `stock`. */
export interface PharmacyBatchRow extends Row {
  id: number;
  hospital_id: number;
  item_id: number;
  batch_no: string;
  /** YYYY-MM-DD, or empty when the pack carries none. */
  expiry_date: string;
  quantity: number;
  created_at: string;
  updated_at: string;
}

/** One trip to the dispensing counter: who it was for, how it was billed, and what went out. */
export interface PharmacyDispenseRow extends Row {
  id: number;
  hospital_id: number;
  /** DSP/26/00001 */
  dispense_no: string;
  patient_id: number | null;
  patient_name: string;
  walk_in_note: string;
  prescription_id: number | null;
  rx_number: string;
  /** none | separate | patient */
  billing: string;
  bill_id: number | null;
  bill_number: string | null;
  admission_id: number | null;
  admission_no: string | null;
  subtotal: number;
  /** Dispensed | Part returned | Returned */
  status: string;
  dispensed_by: string;
  dispensed_by_id?: number | null;
  /** Taken to the patient's bed by a nurse or doctor: the bill is raised as Pending and no payment is taken at the bed. */
  bedside?: boolean | null;
  ward?: string | null;
  bed?: string | null;
  delivered_by_role?: string | null;
  created_at: string;
  updated_at: string;
}

/** One batch drawn from: a single medicine may span several lines when its stock sits in more than one batch. */
export interface PharmacyDispenseLineRow extends Row {
  id: number;
  hospital_id: number;
  dispense_id: number;
  item_id: number;
  medicine_name: string;
  batch_id: number | null;
  batch_no: string;
  expiry_date: string;
  quantity: number;
  returned_qty: number;
  unit_price: number;
  line_total: number;
  /** A Schedule H1 drug: the line goes in the H1 register. Set when the medicine is H1 in the inventory or the pharmacist ticks it. */
  is_h1?: boolean | null;
  created_at: string;
  updated_at: string;
}

export interface PharmacyReturnRow extends Row {
  id: number;
  hospital_id: number;
  dispense_id: number;
  line_id: number;
  medicine_name: string;
  batch_no: string;
  quantity: number;
  /** Usable | Damaged | Expired — usable goes back into its batch, the others are written off. */
  condition: string;
  /** CN/26/00001 when the dispense was billed; empty otherwise. */
  credit_note_no: string;
  credit_value: number;
  reason: string;
  returned_by: string;
  created_at: string;
  updated_at: string;
}

export interface LabTestRow extends Row {
  id: number;
  hospital_id: number;
  /** Tests booked together share one order number (LAB-0001). */
  order_number: string;
  patient_id: number | null;
  patient_name: string;
  patient_age: number;
  test_name: string;
  requested_by: string;
  doctor_id: number | null;
  doctor: string;
  priority: string;
  sample_status: string;
  report_status: string;
  test_date: string;
  collection_date: string;
  amount: number;
  /** The price itself is the routed-to center's call, not the hospital's — only a discount is captured here. */
  discount: number;
  /** "percent" | "amount" — how `discount` should be read. */
  discount_type: string;
  status: string;
  /** Null keeps the test in-house; set once routed to a linked lab center. */
  lab_center_id: number | null;
  /** Uploaded report document as a data URL (PDF/image), when present. */
  report_file: string | null;
  report_file_name: string | null;
  report_note: string | null;
  report_uploaded_by: string | null;
  report_uploaded_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface BillRow extends Row {
  id: number;
  hospital_id: number;
  bill_number: string;
  patient_id: number | null;
  patient_name: string;
  type: string;
  bill_date: string;
  amount: number;
  discount: number;
  gst: number;
  total: number;
  status: string;
  /** A payment mode from Setup → Masters, recorded when the bill is settled at the counter. */
  payment_mode?: string | null;
  /** The doctor the bill is in the name of — payout rules for doctors follow this. */
  doctor_id?: number | null;
  doctor_name?: string | null;
  /** The sponsor contract the bill was raised under (Setup → Sponsors), and what each side owes. */
  contract_id?: number | null;
  contract_name?: string | null;
  payer_share?: number;
  patient_share?: number | null;
  /** The time the bill was raised, "HH:mm" in the hospital's time zone. */
  bill_time?: string | null;
  /** The IPD admission an IPD bill is for, with the dates it covers (admission date, and discharge date once discharged). */
  admission_id?: number | null;
  admission_no?: string | null;
  admission_date?: string | null;
  discharge_date?: string | null;
  /** What had been paid in advance on the admission when the bill was raised. */
  admission_deposit?: number | null;
  /** Who gave how much discount: { hospital|doctor|company|tpa: { percent, amount } } (OPD and IPD bills). */
  discount_details?: Record<string, { percent: number; amount: number }> | null;
  /** A note printed on the bill (for IPD, the remark from Setup → Masters → Billing remarks when the bill is large). */
  remarks?: string | null;
  /** "Cash", or "Cashless" when an insurer / TPA pays; then which one and the policy number. */
  pay_type?: string | null;
  tpa_name?: string | null;
  policy_number?: string | null;
  /** The patient's details as they were when the bill was raised (UHID, age / sex, address, doctors, patient type, …). */
  patient_details?: Record<string, string> | null;
  created_at: string;
  updated_at: string;
}

/** One charge on an invoice: a service from the catalogue (with its price and tax as they were billed) or a custom line. */
export interface BillItemRow extends Row {
  id: number;
  hospital_id: number;
  bill_id: number;
  service_id: number | null;
  code: string;
  name: string;
  quantity: number;
  unit_price: number;
  gst_rate: number;
  hsn_sac: string;
  amount: number;
  /** What the contract pays for this line (0 on a self-pay bill). */
  payer_amount?: number;
  /** A Schedule H1 drug billed on this line: it goes in the H1 register. */
  is_h1?: boolean | null;
  /** Who handed the H1 drug over (a name, the biller by default) and that user's id, so it can be tracked. */
  given_by?: string | null;
  given_by_id?: number | null;
  /** The batch the units came from (several, comma-separated, when a sale spans batches). */
  batch_no?: string | null;
  created_at: string;
  updated_at: string;
}

/** A hospital's connected WhatsApp Business number (Meta Cloud API). The access token is stored encrypted and never leaves the server. */
export interface WhatsappAccountRow extends Row {
  id: number;
  hospital_id: number;
  waba_id: string;
  phone_number_id: string;
  display_phone: string;
  verified_name: string;
  /** AES-256-GCM, `iv.tag.cipher` in base64. */
  access_token_enc: string;
  api_version: string;
  /** embedded (Meta Embedded Signup) | manual */
  connected_via: string;
  /** The app is subscribed to the WABA, so Meta delivers its messages to our webhook. */
  subscribed: boolean;
  /** Answer patients' messages with the chat assistant. */
  bot_enabled: boolean;
  /** Approved template for sending a signing link outside the 24-hour window ("" = plain text only). */
  consent_template: string;
  consent_template_lang: string;
  /** named | positional — must match how the template was created in Meta. */
  consent_template_format: string;
  /** Country calling code digits for numbers saved without one. */
  default_country: string;
  created_at: string;
  updated_at: string;
}

/** One WhatsApp message in or out, for the activity list and delivery tracking. */
export interface WhatsappMessageRow extends Row {
  id: number;
  hospital_id: number;
  /** in | out */
  direction: string;
  /** The patient's number, digits only. */
  phone: string;
  /** bot | consent | test | status */
  kind: string;
  body: string;
  wa_message_id: string | null;
  /** received | sent | delivered | read | failed */
  status: string;
  error: string | null;
  created_at: string;
  updated_at: string;
}

/** What a payout rule earns someone from one bill (a doctor, a referrer, an outside lab). */
export interface BillPayoutRow extends Row {
  id: number;
  hospital_id: number;
  bill_id: number;
  bill_number: string;
  bill_date: string;
  rule_id: number | null;
  rule_name: string;
  role: string;
  /** doctor | referral | centre */
  payee_type: string;
  payee_id: number | null;
  payee_name: string;
  basis: number;
  value_kind: string;
  value: number;
  amount: number;
  /** Pending | Paid | Void */
  status: string;
  paid_on: string | null;
  created_at: string;
  updated_at: string;
}

export interface WardRow extends Row {
  id: number;
  hospital_id: number;
  name: string;
  capacity: number;
  /** ₹ per day for a bed in this ward; shown when picking a bed at admission. */
  daily_rate?: number;
  /** Setup → Ward classes; decides which rate plans and bed-charge service apply to a stay here. */
  ward_class_id?: number | null;
  /** Setup → Facility areas: where in the building the ward is. */
  facility_area_id?: number | null;
  created_at: string;
  updated_at: string;
}

export interface BedTransferRow extends Row {
  id: number;
  hospital_id: number;
  patient_name: string;
  from_label: string;
  to_label: string;
  transfer_date: string;
  reason: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface BedRow extends Row {
  id: number;
  hospital_id: number;
  bed_number: string;
  ward_id: number | null;
  ward: string;
  patient_id: number | null;
  patient_name: string | null;
  patient_code: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface IpdAdmissionRow extends Row {
  id: number;
  hospital_id: number;
  patient_id: number | null;
  patient_name: string;
  patient_age: number;
  patient_code: string;
  admission_date: string;
  ward_id: number | null;
  ward: string;
  bed_id: number | null;
  bed: string;
  doctor_id: number | null;
  doctor: string;
  diagnosis: string;
  credit_limit: number;
  status: string;
  /** ADM/2026/00003 — the number the ward and the bill know the admission by. */
  admission_no?: string;
  /** Emergency | Planned | Day care | Maternity | Transfer in */
  admission_type?: string;
  /** Medico-legal case: police intimation needed. */
  is_mlc?: boolean;
  family_name?: string;
  family_relation?: string;
  family_phone?: string;
  deposit_amount?: number;
  /** Cash | UPI | Card */
  deposit_mode?: string;
  primary_nurse_id?: number | null;
  primary_nurse?: string;
  expected_stay_days?: number | null;
  diet?: string;
  /** "" (not checked) | "No known allergies" | "Has allergies" */
  allergy_status?: string;
  allergies?: string;
  /** Self pay, or the insurer / TPA / sponsor paying. */
  payer?: string;
  planned_discharge_date?: string | null;
  /** The day the patient was discharged, YYYY-MM-DD. */
  discharge_date?: string | null;
  /** The moment the discharge was recorded (ISO), so forms can ask for the time of discharge. */
  discharged_at?: string | null;
  /** The combined (full) bill issued automatically when the patient was discharged: CB-00000001. */
  combined_bill_no?: string | null;
  /** "" | "Doctor's summary" | "Bill cleared" — how far the discharge has got. */
  discharge_stage?: string;
  /** The signed admission consent this admission was made on (one consent covers one admission). */
  admission_consent_id?: number | null;
  created_at: string;
  updated_at: string;
}

/** One day's treatment sheet for an admission. */
export interface IpdSheetRow extends Row {
  id: number;
  hospital_id: number;
  admission_id: number;
  sheet_date: string;
  plan: string;
  /** JSON: [{ id, text, kind: "Nursing" | "Diet", seenBy?, seenAt? }] */
  instructions: string;
  /** JSON: string[] */
  investigations: string;
  /** JSON: { limits: { spo2Below, ... }, other: string[] } */
  call_doctor: string;
  signed_by: string | null;
  signed_at: string | null;
  created_at: string;
  updated_at: string;
}

/** One intake or output entry on the fluid balance chart. */
export interface IpdIoRow extends Row {
  id: number;
  hospital_id: number;
  admission_id: number;
  kind: "In" | "Out";
  category: string;
  amount_ml: number;
  recorded_at: string;
  note: string;
  recorded_by: string;
  created_at: string;
  updated_at: string;
}

export interface OtScheduleRow extends Row {
  id: number;
  hospital_id: number;
  patient_id: number | null;
  patient_name: string;
  procedure: string;
  ot_room: string;
  surgeon_id: number | null;
  surgeon: string;
  anesthetist: string;
  scheduled_date: string;
  scheduled_time: string;
  status: string;
  /** OT/2026/0008 — issued when the surgery is booked. */
  booking_no?: string;
  /** Elective | Emergency | Outdoor */
  case_type?: string;
  /** What the surgery is called on the register ("Open Appendectomy"); `procedure` keeps the free-text description. */
  surgery_name?: string;
  /** Major | Minor | Daycare */
  category?: string;
  procedure_code?: string;
  /** Planned length of the surgery, in minutes (the turnaround buffer is not included). */
  duration_min?: number;
  room_id?: number | null;
  co_surgeon_id?: number | null;
  co_surgeon?: string;
  anesthetist_id?: number | null;
  /** General (GA) | Spinal | Epidural | Local | Sedation (MAC) */
  anaesthesia_type?: string;
  scrub_nurse_id?: number | null;
  scrub_nurse?: string;
  circulating_nurse_id?: number | null;
  circulating_nurse?: string;
  technician_ids?: number[];
  technicians?: string[];
  equipment_ids?: number[];
  equipment?: string[];
  special_requirements?: string;
  /** The booker chose to skip the room / surgeon / equipment conflict check. */
  allow_overlap?: boolean;
  /** Pending | Fit | Unfit — anaesthetic fitness. Never blocks booking; blocks starting (emergencies excepted). */
  fitness?: string;
  started_at?: string | null;
  ended_at?: string | null;
  created_at: string;
  updated_at: string;
}

/** A theatre. */
export interface OtRoomRow extends Row {
  id: number;
  hospital_id: number;
  name: string;
  /** Major | Minor | Daycare */
  kind: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}

/** A piece of theatre equipment that can be booked with a surgery, or taken out of use for maintenance. */
export interface OtEquipmentRow extends Row {
  id: number;
  hospital_id: number;
  name: string;
  /** Available | Maintenance */
  status: string;
  note: string;
  created_at: string;
  updated_at: string;
}

/** A hospital tenant. Doubles as its own settings/letterhead record. */
export interface HospitalRow extends Row {
  id: number;
  code: string;
  status: string;
  name: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  phone: string;
  mobile: string;
  email: string;
  website: string;
  gst_number: string;
  pan_number: string;
  reg_number: string;
  working_hours: unknown;
  /** Attendance geofence centre and radius; unset until an admin configures it. */
  latitude?: number | null;
  longitude?: number | null;
  geofence_radius_m?: number | null;
  /** Tele-consult: whether patients can book video consultations, and the fee (INR) set by an admin. */
  teleconsult_enabled?: boolean;
  teleconsult_price?: number | null;
  /** Who may join a tele-consult's Meet room without being let in: OPEN (default) | TRUSTED | RESTRICTED. */
  teleconsult_meet_access?: string | null;
  /** The brand colour chosen in Settings (a key from src/lib/theme.ts); teal when unset. */
  theme_color?: string | null;
  /** The hospital's own letterhead (a page-sized image as a data URL) that half-size prescriptions are written on, and the page margins (mm) kept clear of its printed header and footer. */
  letterhead_url?: string | null;
  letterhead_top_mm?: number | null;
  letterhead_bottom_mm?: number | null;
  /** A letterhead built from a logo and text (JSON: logo, name, doctor lines, footer lines, colour); used instead of the picture when enabled. */
  letterhead_design?: string | null;
  updated_at: string;
}

/**
 * A radiology center tenant — independent of any hospital, so it can (once
 * linked, see Phase 3) serve more than one.
 */
export interface RadiologyCenterRow extends Row {
  id: number;
  code: string;
  status: string;
  name: string;
  address: string;
  city: string;
  state: string;
  phone: string;
  contact_email: string;
  created_at: string;
  updated_at: string;
}

/** A hospital's request to route radiology work to a center, and the center's answer. */
export interface HospitalRadiologyLinkRow extends Row {
  id: number;
  hospital_id: number;
  radiology_center_id: number;
  /** "Pending" | "Active" | "Rejected" | "Revoked" */
  status: string;
  requested_by: string;
  requested_at: string;
  responded_by: string;
  responded_at: string;
  revoked_by: string;
  revoked_at: string;
  created_at: string;
  updated_at: string;
}

/**
 * A lab center tenant — independent of any hospital, so it can (once linked)
 * serve more than one. Mirrors RadiologyCenterRow exactly.
 */
export interface LabCenterRow extends Row {
  id: number;
  code: string;
  status: string;
  name: string;
  address: string;
  city: string;
  state: string;
  phone: string;
  contact_email: string;
  created_at: string;
  updated_at: string;
}

/** A hospital's request to route lab work to a center, and the center's answer. */
export interface HospitalLabLinkRow extends Row {
  id: number;
  hospital_id: number;
  lab_center_id: number;
  /** "Pending" | "Active" | "Rejected" | "Revoked" */
  status: string;
  requested_by: string;
  requested_at: string;
  responded_by: string;
  responded_at: string;
  revoked_by: string;
  revoked_at: string;
  created_at: string;
  updated_at: string;
}

/** A platform-admin invoice billing a hospital tenant for its Samvaad HMS subscription/usage. */
export interface PlatformBillRow extends Row {
  id: number;
  bill_number: string;
  hospital_id: number;
  hospital_name: string;
  period: string;
  amount: number;
  gst: number;
  total: number;
  /** "Pending" | "Paid" | "Overdue" */
  status: string;
  issued_date: string;
  due_date: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface AuditLogRow extends Row {
  id: number;
  hospital_id: number;
  actor_id: number | null;
  actor_name: string;
  action: string;
  entity: string;
  entity_id: string;
  meta: unknown;
  created_at: string;
}

export interface BloodDonorRow extends Row {
  id: number;
  hospital_id: number;
  /** BD/26/00080 — issued at registration. */
  donor_no?: string;
  name: string;
  /** Kept for donors registered before the date of birth was captured; newer ones derive age from `dob`. */
  age: number;
  gender: string;
  /** "A+", "O-", … */
  blood_group: string;
  phone: string;
  dob?: string | null;
  /**
   * Only the TYPE and the LAST FOUR characters of the ID proof are ever stored — never the full number.
   * `aadhaar_number` is the old field and is no longer written.
   */
  id_proof_type?: string;
  id_proof_last4?: string;
  aadhaar_number?: string;
  last_donation_date: string;
  total_donations: number;
  /** Eligible | Deferred */
  status: string;
  deferral_reason?: string;
  /** yyyy-mm-dd the deferral ends, or null for an open-ended one. */
  deferred_until?: string | null;
  created_at: string;
  updated_at: string;
}

export interface SerologyResult {
  hiv: string;
  hbsag: string;
  hcv: string;
  malaria: string;
  syphilis: string;
}

/** One bag of blood or one blood component, from collection until it is transfused or discarded. */
export interface BloodUnitRow extends Row {
  id: number;
  hospital_id: number;
  /** BU/26/00262 — minted on the server at collection. */
  unit_no: string;
  /** Donation | Purchased */
  source: string;
  donor_id: number | null;
  donor_no: string;
  /** Where a purchased unit came from. */
  supplier: string;
  bag_no: string;
  blood_group: string;
  /** Whole blood | PRBC | Platelets | Plasma | Cryoprecipitate */
  component: string;
  volume_ml: number;
  collected_on: string;
  expiry_on: string;
  /** "" = not tested yet, else Negative | Reactive, for each of the five mandatory tests. */
  serology: SerologyResult;
  serology_by: string | null;
  serology_on: string | null;
  /** Quarantined | Available | Cross-matched | Issued | Processed | Discarded */
  status: string;
  /** The donation this unit came from — a processed whole blood and its components share it, and so share serology. */
  root_unit_id: number | null;
  parent_unit_id: number | null;
  /** The day the unit left stock (issued, processed or discarded), for the "as on a date" stock register. */
  left_on: string | null;
  discard_reason: string;
  discarded_by: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

/** A request to cross-match a unit against a patient; the unit is held for it while it is open. */
export interface BloodCrossmatchRow extends Row {
  id: number;
  hospital_id: number;
  /** XM/26/00012 */
  xm_no: string;
  patient_id: number | null;
  patient_name: string;
  patient_code: string;
  unit_id: number;
  unit_no: string;
  unit_group: string;
  unit_component: string;
  requested_at: string;
  requested_by: string;
  /** pending | compatible | incompatible */
  result: string;
  result_by: string | null;
  result_at: string | null;
  /** requested | resulted | issued | cancelled */
  status: string;
  created_at: string;
  updated_at: string;
}

export interface TransfusionReaction {
  at: string;
  by: string;
  kind: string;
  /** Mild | Moderate | Severe */
  severity: string;
  note: string;
}

/** A compatible, cross-matched unit handed over for a patient, and what became of it. */
export interface BloodTransfusionRow extends Row {
  id: number;
  hospital_id: number;
  /** BI/26/00027 */
  issue_no: string;
  crossmatch_id: number;
  patient_id: number | null;
  patient_name: string;
  patient_code: string;
  unit_id: number;
  unit_no: string;
  unit_group: string;
  unit_component: string;
  issued_at: string;
  issued_by: string;
  /** When the transfusion finished, or null while it hasn't. */
  transfused_at: string | null;
  transfused_by: string | null;
  /** "" | "returned · restock" | "returned · wasted" */
  disposition: string;
  returned_at: string | null;
  reactions: TransfusionReaction[];
  created_at: string;
  updated_at: string;
}

export interface RadiologyTestRow extends Row {
  id: number;
  hospital_id: number;
  /** Studies ordered together share one order number (RAD-0001). */
  order_number: string;
  patient_id: number | null;
  patient_name: string;
  patient_age: number;
  test_name: string;
  scan_status: string;
  report_status: string;
  test_date: string;
  amount: number;
  /** The price itself is the routed-to center's call, not the hospital's — only a discount is captured here. */
  discount: number;
  /** "percent" | "amount" — how `discount` should be read. */
  discount_type: string;
  /** "Routine" | "Urgent" | "STAT" — chosen by the ordering doctor. */
  priority: string;
  status: string;
  doctor_id: number | null;
  doctor: string;
  /** Null keeps the study in-house; set once routed to a linked center. */
  radiology_center_id: number | null;
  /** Uploaded report document as a data URL (PDF/image), when present. */
  report_file: string | null;
  report_file_name: string | null;
  report_note: string | null;
  report_uploaded_by: string | null;
  report_uploaded_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AmbulanceRow extends Row {
  id: number;
  hospital_id: number;
  vehicle_number: string;
  model: string;
  driver_name: string;
  driver_phone: string;
  /** "Available" | "On Call" (shown as Dispatched) | "Maintenance" (shown as Off road) */
  status: string;
  /** The short name the dispatch board shows (AMB-01). Older rows have none; the DTO derives one. */
  code?: string;
  /** Basic Life Support (BLS), Neonatal … */
  vehicle_type?: string;
  created_at: string;
  updated_at: string;
}

export interface AmbulanceCallRow extends Row {
  id: number;
  hospital_id: number;
  patient_name: string;
  phone: string;
  pickup_location: string;
  drop_location: string;
  ambulance_id: number | null;
  vehicle_number: string;
  driver_name: string;
  call_date: string;
  call_time: string;
  amount: number;
  /** "Queued" | "Dispatched" (en route to pickup) | "At scene" | "Transporting" | "Completed" | "Cancelled" */
  status: string;
  /** AMB/26/00041 — older rows have none. */
  call_no?: string;
  call_type?: string;
  patient_id?: number | null;
  dispatched_at?: string | null;
  at_scene_at?: string | null;
  closed_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface BirthRecordRow extends Row {
  id: number;
  hospital_id: number;
  child_name: string;
  gender: string;
  birth_date: string;
  birth_time: string;
  weight_kg: number;
  mother_name: string;
  father_name: string;
  phone: string;
  address: string;
  created_at: string;
  updated_at: string;
}

export interface DeathRecordRow extends Row {
  id: number;
  hospital_id: number;
  deceased_name: string;
  gender: string;
  age: number;
  death_date: string;
  death_time: string;
  guardian_name: string;
  cause: string;
  phone: string;
  address: string;
  created_at: string;
  updated_at: string;
}

export interface TpaRow extends Row {
  id: number;
  hospital_id: number;
  name: string;
  code: string;
  contact_person: string;
  phone: string;
  email: string;
  address: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface TpaClaimRow extends Row {
  id: number;
  hospital_id: number;
  tpa_id: number | null;
  tpa_name: string;
  patient_id: number | null;
  patient_name: string;
  bill_number: string;
  claim_amount: number;
  approved_amount: number;
  claim_date: string;
  status: string;
  created_at: string;
  updated_at: string;
}

/**
 * A planned return visit for a patient (a "follow-up"): booked by a doctor or the front desk, then marked
 * Done when the patient comes, or Missed when they stay away. A Pending one whose date has passed is "due".
 */
export interface FollowUpRow extends Row {
  id: number;
  hospital_id: number;
  patient_id: number | null;
  patient_name: string;
  patient_code: string;
  doctor_id: number | null;
  doctor: string;
  reason: string;
  /** yyyy-mm-dd the patient is due back. */
  due_on: string;
  status: string;
  /** Who booked it, and in what role (Doctor, Receptionist, …). */
  created_by: string;
  created_by_role: string;
  /** Who marked it Done/Missed, and in what role; null while Pending. */
  resolved_by: string | null;
  resolved_by_role: string | null;
  resolved_on: string | null;
  /** How many times the date was moved. */
  reschedules: number;
  note: string;
  created_at: string;
  updated_at: string;
}

/** A lead captured before registration: someone who asked about a service and may later become a patient. */
export interface EnquiryRow extends Row {
  id: number;
  hospital_id: number;
  name: string;
  mobile: string;
  department: string;
  interested_in: string;
  source: string;
  estimated_value: number;
  /** When to contact them next (yyyy-mm-dd), or null when nothing is scheduled. */
  /** yyyy-mm-dd the lead is to be called back (named for the old "follow up" wording; not a patient follow-up). */
  follow_up_on: string | null;
  notes: string;
  /** Open → Contacted → Converted (became a patient) or Closed (lost). */
  status: string;
  /** How many times they have been contacted so far, counting the first enquiry. */
  contacts: number;
  converted_patient_id: number | null;
  history: { at: string; by: string; note: string; nextOn: string | null }[];
  created_at: string;
  updated_at: string;
}

export interface FinanceIncomeRow extends Row {
  id: number;
  hospital_id: number;
  category: string;
  description: string;
  invoice_number: string;
  amount: number;
  entry_date: string;
  created_at: string;
  updated_at: string;
}

export interface FinanceExpenseRow extends Row {
  id: number;
  hospital_id: number;
  category: string;
  description: string;
  invoice_number: string;
  amount: number;
  entry_date: string;
  created_at: string;
  updated_at: string;
}

export interface InventoryItemRow extends Row {
  id: number;
  hospital_id: number;
  name: string;
  category: string;
  unit: string;
  stock: number;
  min_stock: number;
  supplier: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface InventoryIssueRow extends Row {
  id: number;
  hospital_id: number;
  item_id: number | null;
  item_name: string;
  department: string;
  quantity: number;
  issued_to: string;
  issue_date: string;
  note: string;
  created_at: string;
  updated_at: string;
}

export interface TaskRow extends Row {
  id: number;
  hospital_id: number;
  title: string;
  description: string;
  goal: string;
  assignee_id: number | null;
  assignee_name: string;
  /** Everyone the task is given to; older tasks have only assignee_id / assignee_name. */
  assignee_ids?: number[] | null;
  assignee_names?: string[] | null;
  assigned_by: string;
  priority: string;
  status: string;
  due_date: string;
  created_at: string;
  updated_at: string;
}

export interface ChatThreadRow extends Row {
  id: number;
  hospital_id: number | null;
  radiology_center_id: number | null;
  lab_center_id: number | null;
  user_id: number;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface ChatMessageRow extends Row {
  id: number;
  thread_id: number;
  role: string;
  content: string;
  sources: string[] | null;
  /** The patient this reply resolved to, if any — powers a "View patient" link. */
  patient_id: number | null;
  /** AI tokens this reply used (assistant messages only; absent on older rows). */
  tokens_in?: number | null;
  tokens_out?: number | null;
  tokens_total?: number | null;
  created_at: string;
}

/** Points an administrator added to (or took off) a patient's loyalty score by hand. */
export interface LoyaltyAdjustmentRow extends Row {
  id: number;
  hospital_id: number;
  patient_id: number;
  points: number;
  reason: string;
  by_user_id: number | null;
  by_name: string;
  created_at: string;
}

/** A cashless pre-authorisation request for one patient on one insurer's form. The form's details are kept as JSON values under the standard field keys. */
export interface PreauthFormRow extends Row {
  id: number;
  hospital_id: number;
  form_key: string;
  form_name: string;
  patient_id: number | null;
  patient_name: string;
  admission_id: number | null;
  doctor_id: number | null;
  doctor_name: string;
  /** Draft → Awaiting doctor → Awaiting stamp → Ready. */
  status: string;
  values: Record<string, string>;
  created_by_id: number | null;
  created_by: string;
  doctor_signed_at: string | null;
  doctor_signed_by: string | null;
  /** The signature was applied automatically (the doctor had auto-sign on), not by hand. */
  doctor_signed_auto?: boolean;
  doctor_signature_img: string | null;
  doctor_stamp_img: string | null;
  stamped_at: string | null;
  stamped_by: string | null;
  hospital_stamp_img: string | null;
  /** The patient's own signature on this form (a PNG / JPEG / WebP data URL), who captured it and when. */
  patient_signature_img?: string | null;
  patient_signed_at?: string | null;
  patient_signed_by?: string | null;
  created_at: string;
  updated_at: string;
}

/** An awareness programme a hospital posts for patients: a health camp, a webinar, a vaccination drive. Shown in the patient portal once published. */
export interface AwarenessEventRow extends Row {
  id: number;
  hospital_id: number;
  hospital_name: string;
  title: string;
  category: string;
  /** One or two lines for the card and the notification. */
  summary: string;
  details: string;
  /** yyyy-mm-dd; empty for a programme with no fixed day. */
  event_date: string;
  event_time: string;
  end_date: string;
  /** In person | Online */
  mode: string;
  venue: string;
  link: string;
  contact: string;
  /** all = every patient on the portal; hospital = only this hospital's patients. */
  audience: string;
  /** A picture: an https link or a small data URL. */
  image: string;
  /** Draft | Published | Cancelled */
  status: string;
  published_at: string | null;
  cancelled_at: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

/** That a patient has opened a programme (or its notification), so the portal can show what is new. */
export interface AwarenessReadRow extends Row {
  id: number;
  hospital_id: number;
  patient_id: number;
  event_id: number;
  /** Patient portal updates feed: the text id of an item that is not an awareness programme ("rx-7", "bill-311"); event_id is 0 for these. */
  key?: string | null;
  read_at: string;
}

/**
 * One form of an admission's case file (progress note, treatment sheet, TPR chart, …). The whole form is kept as one JSON value, and
 * `version` goes up on every save so two people editing at once can't silently overwrite each other.
 */
export interface CaseFileEntryRow extends Row {
  id: number;
  hospital_id: number;
  admission_id: number;
  /** Which form: progress_note, treatment_sheet, … (see src/lib/casefile/forms.ts). */
  form_key: string;
  data: Record<string, unknown>;
  version: number;
  updated_by: string;
  created_at: string;
  updated_at: string;
}

/** The signatures and stamps placed by hand on one patient's claim or pre-auth form (see form-signing-service.ts). */
export interface FormSigningRow extends Row {
  id: number;
  hospital_id: number;
  /** claim | preauth */
  form_type: SigningFormType;
  /** The admission for a claim form, the pre-auth form's id otherwise. */
  form_ref: number;
  /** Which insurer's layout the places belong to. */
  form_key: string;
  patient_id: number | null;
  images: SigningImage[];
  marks: SigningMark[];
  taken_over: AutoKind[];
  /** Goes up on every save so two people can't silently overwrite each other. */
  version: number;
  updated_by: string;
  created_at: string;
  updated_at: string;
}

/** The text of one lab or radiology report, kept beside the uploaded file (see report-text-service.ts). */
export interface ReportTextRow extends Row {
  id: number;
  hospital_id: number;
  /** lab | radiology */
  kind: "lab" | "radiology";
  test_id: number;
  /** Fingerprint of the file the text came from: a new upload leaves this text behind. */
  source_key: string;
  text: string;
  /** pdf (read from the PDF itself) | ai (read from a scan or photo) | typed */
  method: "pdf" | "ai" | "typed" | null;
  /** draft | checked */
  status: "draft" | "checked";
  read_note: string;
  checked_by: string | null;
  checked_at: string | null;
  updated_by: string;
  /** Goes up on every change so a check can't be saved over a newer file or edit. */
  version: number;
  created_at: string;
  updated_at: string;
}

/** An image a person or the hospital keeps for signing forms: a doctor's signature, a doctor's stamp, or the hospital's stamp (owner_id 0). */
export interface SignatureAssetRow extends Row {
  id: number;
  hospital_id: number;
  /** doctor_signature | doctor_stamp (a doctor's own) | desk_doctor_signature | desk_doctor_stamp (saved for a doctor, owner_id = doctor's id) | hospital_stamp */
  kind: string;
  /** The user's id for a doctor's images; 0 for the hospital's stamp. */
  owner_id: number;
  /** A PNG, JPEG or WebP data URL. */
  image: string;
  /** On a doctor's signature: forms sent to them are signed automatically. */
  auto_sign?: boolean;
  updated_by: string;
  created_at: string;
  updated_at: string;
}

/** Staff chat: one hospital-wide channel, one-to-one chats and groups. (The KAYA AI assistant has its own chat_threads.) */
export interface TeamConversationRow extends Row {
  id: number;
  hospital_id: number;
  kind: "everyone" | "direct" | "group";
  /** Unique: "everyone:<hospital>", "direct:<hospital>:<low user>:<high user>" or "group:<random>". */
  key: string;
  /** A group's name ("" for the other kinds). */
  name: string;
  created_by: number | null;
  last_message_id: number;
  created_at: string;
  updated_at: string;
}

/** Who is in a conversation and how far they have read. For the hospital-wide channel this only records reading. */
export interface TeamMemberRow extends Row {
  id: number;
  hospital_id: number;
  conversation_id: number;
  user_id: number;
  role: "admin" | "member";
  /** Only messages with a larger id are visible to this person (a late joiner doesn't get a group's history). */
  from_message_id: number;
  last_read_message_id: number;
  created_at: string;
  updated_at: string;
}

export interface TeamMessageRow extends Row {
  id: number;
  hospital_id: number;
  conversation_id: number;
  sender_id: number;
  body: string;
  created_at: string;
  updated_at: string;
}

/** Something a person should see in their notifications: one row per recipient. */
export interface NotificationRow extends Row {
  id: number;
  hospital_id: number;
  user_id: number;
  kind: string;
  title: string;
  body: string;
  link: string;
  read_at: string | null;
  created_at: string;
}

/** One ledger line per AI answer, kept even if the chat thread is later deleted, so usage reports stay complete. */
export interface AiTokenUsageRow extends Row {
  id: number;
  hospital_id: number | null;
  user_id: number;
  user_name: string;
  role: string;
  thread_id: number | null;
  message_id: number | null;
  prompt_tokens: number;
  output_tokens: number;
  total_tokens: number;
  /** "YYYY-MM": the quota month this usage counts against. */
  month: string;
  created_at: string;
}

/** One Gemini call made by the scribe, prescription review or WhatsApp bot, with its tokens and what it cost in rupees. */
export interface AiFeatureUsageRow extends Row {
  id: number;
  hospital_id: number;
  /** scribe | rx_review | whatsapp_bot | report_text */
  feature: string;
  user_id: number | null;
  user_name: string;
  /** The patient's number for the WhatsApp bot (last 10 digits), so replies can be limited per number. */
  ref: string;
  prompt_tokens: number;
  output_tokens: number;
  audio_tokens: number;
  total_tokens: number;
  cost_inr: number;
  month: string;
  created_at: string;
}

/** A monthly token limit. user_id null = the default for everyone in that hospital; otherwise that person's own limit. */
export interface AiTokenLimitRow extends Row {
  id: number;
  hospital_id: number | null;
  user_id: number | null;
  /** null = follows the hospital default (the row then exists only to hold `blocked`). */
  monthly_limit: number | null;
  /** An admin has paused this person's AI use. */
  blocked?: boolean;
  updated_by: string;
  created_at: string;
  updated_at: string;
}

/** Extra tokens an admin gave one person for one month, on top of their limit. */
export interface AiTokenGrantRow extends Row {
  id: number;
  hospital_id: number | null;
  user_id: number;
  month: string;
  tokens: number;
  note: string;
  granted_by: string;
  created_at: string;
}

export interface PurchaseOrderRow extends Row {
  id: number;
  hospital_id: number;
  po_number: string;
  supplier: string;
  supplier_id?: number | null;
  order_date: string;
  expected_date: string;
  item_count: number;
  /** The goods total (before any supplier credit). */
  total: number;
  status: string;
  notes: string;
  /** "Cash" (paid now) or "Credit" (paid to the supplier later). */
  payment_type?: string | null;
  /** "Paid" / "Unpaid". */
  payment_status?: string | null;
  /** Supplier credit (from stock returned earlier) taken off this bill, and what is left to pay. */
  credit_applied?: number | null;
  net_payable?: number | null;
  created_at: string;
  updated_at: string;
}

export interface PurchaseOrderItemRow extends Row {
  id: number;
  purchase_order_id: number;
  pharmacy_item_id: number | null;
  medicine_name: string;
  quantity: number;
  unit_cost: number;
  manufacturer?: string | null;
  manufacturer_id?: number | null;
  hsn?: string | null;
  is_h1?: boolean | null;
  created_at: string;
}

/**
 * The money side of stock returned to a supplier. A return earns the same amount as credit with that supplier and manufacturer;
 * the next purchase bill for the same pair uses it up. Each row is one movement (positive = credit earned or given back,
 * negative = credit used), so the history reads as it happened and the balance is the sum.
 */
export interface SupplierCreditRow extends Row {
  id: number;
  hospital_id: number;
  supplier: string;
  supplier_id?: number | null;
  manufacturer: string;
  manufacturer_id?: number | null;
  /** "Return" (stock sent back, credit earned) | "Applied" (used on a purchase bill) | "Reversal" (a bill's credit given back) | "Adjustment". */
  entry_type: string;
  /** + credit earned / given back, − credit used. */
  amount: number;
  reference: string;
  purchase_order_id?: number | null;
  pharmacy_item_id?: number | null;
  medicine_name?: string | null;
  quantity?: number | null;
  unit_cost?: number | null;
  reason?: string | null;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

export interface PharmacySaleRow extends Row {
  id: number;
  hospital_id: number;
  sale_number: string;
  patient_id: number | null;
  patient_name: string;
  prescription_id: number | null;
  rx_number: string;
  item_count: number;
  subtotal: number;
  discount: number;
  total: number;
  payment_mode: string;
  sale_date: string;
  bill_id: number | null;
  created_at: string;
  updated_at: string;
}

export interface PharmacySaleItemRow extends Row {
  id: number;
  sale_id: number;
  pharmacy_item_id: number | null;
  medicine_name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  /** A Schedule H1 drug: the line goes in the H1 register. */
  is_h1?: boolean | null;
  /** Who handed the H1 drug over (a name, the biller by default) and that user's id, so it can be tracked. */
  given_by?: string | null;
  given_by_id?: number | null;
  /** The batch the units came from (several, comma-separated, when a sale spans batches). */
  batch_no?: string | null;
  created_at: string;
}

export interface StaffAttendanceRow extends Row {
  id: number;
  hospital_id: number;
  staff_id: number;
  staff_name: string;
  work_date: string;
  punch_in: string;
  punch_out: string;
  /** Minutes between punch in and punch out; 0 until punched out. */
  minutes: number;
  status: string;
  note: string;
  /** "manual" (punched by an admin) or "qr" (staff scanned the reception QR). */
  method?: string;
  /** Exact ISO instants — the display strings above lose the date and timezone. */
  punch_in_at?: string | null;
  punch_out_at?: string | null;
  /** GPS fix and metres from the hospital at each QR scan. */
  in_lat?: number | null;
  in_lng?: number | null;
  in_distance_m?: number | null;
  out_lat?: number | null;
  out_lng?: number | null;
  out_distance_m?: number | null;
  created_at: string;
  updated_at: string;
}

export interface IpdNoteRow extends Row {
  id: number;
  admission_id: number;
  /** "Daily Note" | "Doctor Round" | "Diet" — one table, three timelines. */
  note_type: string;
  note_date: string;
  note_time: string;
  author: string;
  content: string;
  created_at: string;
  updated_at: string;
}

export interface IpdMedicationRow extends Row {
  id: number;
  admission_id: number;
  medicine_name: string;
  dosage: string;
  frequency: string;
  route: string;
  start_date: string;
  end_date: string;
  /** "Active" | "Stopped" | "Completed" */
  status: string;
  last_given_at: string;
  notes: string;
  /** "HH:mm,HH:mm": the times of day the doctor wants it given (morning, afternoon, evening and any extra). Empty = the ward's usual drug rounds. */
  dose_times?: string | null;
  created_at: string;
  updated_at: string;
}

/** One set of bedside observations. `recorded_at` is a full ISO instant. */
export interface IpdVitalRow extends Row {
  id: number;
  hospital_id: number;
  admission_id: number;
  recorded_at: string;
  temp_c: number | null;
  pulse: number | null;
  bp_systolic: number | null;
  bp_diastolic: number | null;
  spo2: number | null;
  resp_rate: number | null;
  note: string;
  recorded_by: string;
  created_at: string;
  updated_at: string;
}

/** A bottle / bag of IV fluid running on a patient. */
export interface IpdIvLineRow extends Row {
  id: number;
  hospital_id: number;
  admission_id: number;
  fluid: string;
  volume_ml: number;
  rate_ml_hr: number;
  started_at: string;
  stopped_at: string | null;
  /** Running | Stopped | Completed */
  status: string;
  started_by: string;
  note: string;
  created_at: string;
  updated_at: string;
}

/** What happened to one scheduled dose of a medication: given, or held back on purpose. */
export interface IpdDoseLogRow extends Row {
  id: number;
  hospital_id: number;
  admission_id: number;
  medication_id: number;
  /** The slot this entry answers, as a full ISO instant. */
  scheduled_at: string;
  /** Given | Held */
  status: string;
  given_at: string;
  given_by: string;
  note: string;
  created_at: string;
  updated_at: string;
}

/** A job or reminder for the ward — optionally about one admission. */
export interface IpdNursingTaskRow extends Row {
  id: number;
  hospital_id: number;
  admission_id: number | null;
  title: string;
  /** Full ISO instant, or null when it has no time. */
  due_at: string | null;
  /** To do | Done */
  status: string;
  created_by: string;
  done_by: string | null;
  done_at: string | null;
  created_at: string;
  updated_at: string;
}

/** A shift-handover note about one patient. */
export interface IpdHandoverRow extends Row {
  id: number;
  hospital_id: number;
  admission_id: number;
  /** Morning | Evening | Night */
  shift: string;
  /** yyyy-mm-dd the shift started. */
  shift_date: string;
  note: string;
  author: string;
  created_at: string;
  updated_at: string;
}

/** An alert a nurse has acknowledged or dismissed. Alerts are derived, so they are identified by a stable key. */
export interface IpdAlertAckRow extends Row {
  id: number;
  hospital_id: number;
  alert_key: string;
  /** Acknowledged | Dismissed */
  action: string;
  by: string;
  created_at: string;
  updated_at: string;
}

export interface ChecklistItemDef {
  key: string;
  label: string;
  required: boolean;
  /** Sub-lines ticked individually under this heading. */
  children?: { key: string; label: string }[];
}

export interface IpdChecklistTemplateRow extends Row {
  id: number;
  hospital_id: number;
  name: string;
  /** "Inpatient (IPD)" | "OPD" — where it is used. */
  scope: string;
  description: string;
  items: ChecklistItemDef[];
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ChecklistTick {
  done: boolean;
  by: string | null;
  at: string | null;
}

export interface IpdChecklistRow extends Row {
  id: number;
  hospital_id: number;
  template_id: number | null;
  name: string;
  scope: string;
  admission_id: number | null;
  patient_id: number | null;
  patient_name: string;
  patient_code: string;
  /** The template's items, copied at start so later template edits never change a running checklist. */
  items: ChecklistItemDef[];
  /** Tick state by item / child key. */
  ticks: Record<string, ChecklistTick>;
  /** In progress | Complete | Cancelled */
  status: string;
  started_by: string;
  completed_by: string | null;
  completed_at: string | null;
  cancelled_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface DocumentRow extends Row {
  id: number;
  hospital_id: number;
  /** What the file is attached to, e.g. "patient" | "lab" | "donor". */
  owner_type: string;
  owner_id: number;
  category: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  storage_key: string;
  uploaded_by: string;
  /** The name shown in lists; defaults to the file name. */
  title?: string | null;
  /** A paper's own reference or certificate number. */
  reference_no?: string | null;
  /** MRD folder the file is kept in (null = not filed). */
  folder_id?: number | null;
  /** Retention state: Active | Due | Extended. A null state means Active. (A disposed document is deleted; its audit entry is the record.) */
  retention_state?: string | null;
  /** Extended to this date by a reviewer; until then the policy's years decide. */
  retain_until?: string | null;
  retention_note?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  /** Patient portal: whether the patient may see this file (staff files are hidden until someone shares them), where it came from, and
   *  for a patient's own upload whether staff have accepted it. */
  visible_to_patient?: boolean | null;
  source?: "hospital" | "patient" | null;
  review_status?: "pending" | "approved" | "rejected" | null;
  rejection_reason?: string | null;
  /** The patient's own note sent with an upload. */
  upload_note?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ScribeNoteRow extends Row {
  id: number;
  hospital_id: number;
  appointment_id: number | null;
  patient_id: number | null;
  patient_name: string;
  doctor_id: number | null;
  doctor_name: string;
  transcript: string;
  brief: string;
  language: string;
  duration_sec: number;
  status: string;
  created_at: string;
  updated_at: string;
}

/**
 * A doctor's personal "quick fill" prescription template — private to the
 * doctor who created it, not shared across the practice.
 */
export interface DoctorDiagnosisRow extends Row {
  id: number;
  hospital_id: number;
  doctor_id: number;
  name: string;
  /** ICD-10 code when the doctor picked one, else "". */
  code: string;
  /** How many prescriptions have used it, so the ones used most come first. */
  use_count: number;
  last_used_at: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * What the patient mobile app keeps that the rest of the HMS has no table for, in one place: sign-in codes, connected doctors and hospitals,
 * medicine reminder plans and dose marks, app notifications and their settings, device push tokens, the WhatsApp number, appointment
 * reminders, the profile photo. `kind` says which; `key` identifies one row within a kind for a patient; `data` is the content.
 */
export interface MobileRecordRow extends Row {
  id: number;
  hospital_id: number | null;
  /** The patient it belongs to; null for sign-in codes (kept by phone in `key`). */
  patient_id: number | null;
  kind: string;
  key: string;
  data: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

/**
 * A change to their own details that a patient asked for in the patient portal. Nothing is written to the patient's record until front-desk
 * staff apply it: `previous` and `changes` keep both sides so the staff see exactly what would change.
 */
export interface PatientUpdateRequestRow extends Row {
  id: number;
  hospital_id: number;
  patient_id: number;
  /** The new values, keyed as the portal sent them (phone, email, address, city, state, pincode, emergencyName, …). */
  changes: Record<string, unknown>;
  previous: Record<string, unknown>;
  status: "pending" | "applied" | "rejected";
  via: string;
  decision_note: string | null;
  decided_by: string | null;
  decided_at: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * What a doctor prescribed for a disease: one row per doctor, disease and medicine, written every time they issue a prescription. The
 * dose, pattern, timing and duration are the ones used last, and use_count is how many prescriptions have used it, so the next patient
 * with the same disease can be offered the doctor's usual medicines.
 */
export interface DoctorDiseaseMedicineRow extends Row {
  id: number;
  hospital_id: number;
  doctor_id: number;
  /** The disease as written, and its lower-case key without the ICD code (what rows are matched on). */
  diagnosis: string;
  diagnosis_key: string;
  medicine_id: number | null;
  medicine_name: string;
  medicine_key: string;
  dosage: string;
  frequency: string;
  timing: string;
  duration: string;
  instructions: string;
  use_count: number;
  last_used_at: string;
  created_at: string;
  updated_at: string;
}

/** A remark a doctor keeps to use again (their own list), or advice kept for one patient. */
export interface SavedNoteRow extends Row {
  id: number;
  hospital_id: number;
  doctor_id: number | null;
  /** Set for advice kept for a patient; null for a doctor's own remark. */
  patient_id: number | null;
  /** "timing" is a doctor's own wording for when to take a medicine ("30 minutes before food"). */
  kind: "remark" | "advice" | "timing";
  text: string;
  use_count: number;
  created_at: string;
  updated_at: string;
}

/** A diagnosis a doctor recorded for a patient (on a prescription), so the patient's and the doctor's records both show it. */
export interface PatientDiagnosisRow extends Row {
  id: number;
  hospital_id: number;
  patient_id: number;
  doctor_id: number | null;
  doctor: string;
  diagnosis_id: number | null;
  name: string;
  kind: string;
  prescription_id: number | null;
  rx_number: string;
  recorded_on: string;
  created_at: string;
  updated_at: string;
}

export interface PrescriptionTemplateRow extends Row {
  id: number;
  hospital_id: number;
  doctor_id: number;
  name: string;
  /** Array of { medicineName, dosage, frequency, duration, instructions }. */
  items: unknown;
  created_at: string;
  updated_at: string;
}

/**
 * A tele-consult booking, from the moment a patient (or the tele-caller)
 * starts one until it becomes an appointment. Holds the server-side booking
 * intent so nothing sensitive needs to ride in the payment order's notes, and
 * the payment reference used to confirm it exactly once.
 */
export interface TeleconsultBookingRow extends Row {
  id: number;
  hospital_id: number;
  patient_id: number;
  patient_name: string;
  patient_email: string | null;
  doctor_id: number;
  doctor_name: string;
  appointment_date: string;
  /** 12-hour "h:mm AM/PM", the same format appointments use. */
  appointment_time: string;
  reason: string;
  /** Fee in INR, fixed by the server from the hospital's price when the booking was created. */
  amount: number;
  currency: string;
  /** "portal" (patient app), "link" (the HMS booking link a tele-caller sent) or "staff" (booked by staff in the HMS). */
  source: string;
  /** pending_payment → confirmed, or failed / slot_conflict / cancelled. */
  status: string;
  /** razorpay | mock | cash | upi | card | waived | free */
  payment_mode: string;
  gateway_order_id: string | null;
  gateway_payment_id: string | null;
  paid_at: string | null;
  appointment_id: number | null;
  failure_reason: string | null;
  created_by: number | null;
  /** Set when the fee was returned (online refund id, or a note for cash/UPI that staff hand back). */
  refund_reference?: string | null;
  refunded_at?: string | null;
  /** When the patient accepted the video-consultation consent (null when the hospital doesn't ask for one), and the wording they accepted. */
  consent_accepted_at?: string | null;
  consent_text?: string | null;
  created_at: string;
  updated_at: string;
}

/** A hospital's connected Google account, used to create Meet links on its calendar. */
export interface GoogleConnectionRow extends Row {
  id: number;
  hospital_id: number;
  account_email: string;
  /** AES-GCM encrypted refresh token (see google-meet.ts); never returned to the client. */
  refresh_token_enc: string;
  connected_by: number | null;
  /** Scopes Google actually granted (the user can untick some). */
  scopes?: string;
  /** The connection exists but can't be used (calendar access missing, revoked or expired) — the admin must reconnect. */
  needs_reconnect?: boolean;
  last_error?: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * One row per payment attempt for a tele-consult — the transaction ledger.
 * Ties the gateway's ids to the booking, the appointment, the patient and the
 * doctor so any payment can be traced to its appointment (and back) by id.
 * Written by whichever of the webhook, the patient's confirmation call, the
 * reconciliation sweep or staff sees the payment first; updated by the rest.
 */
export interface TeleconsultPaymentRow extends Row {
  id: number;
  hospital_id: number;
  booking_id: number;
  appointment_id: number | null;
  patient_id: number;
  patient_name: string;
  doctor_id: number;
  doctor_name: string;
  order_id: string | null;
  /** The gateway payment id (unique); staff payments use their receipt reference or a generated "STAFF-…" id. */
  payment_id: string | null;
  /** Fee in INR (main units). */
  amount: number;
  currency: string;
  /** razorpay | mock | cash | upi | card | waived | free */
  mode: string;
  /** Gateway's method (card, upi, netbanking, …) when known. */
  method: string | null;
  /** created | authorized | captured | failed | refunded */
  status: string;
  signature_verified: boolean;
  /** verify | webhook | sweep | staff | system */
  recorded_via: string;
  error_code: string | null;
  error_description: string | null;
  /** Anything staff should look at (amount mismatch, unverified confirmation, …). */
  note: string | null;
  gateway_email: string | null;
  gateway_contact: string | null;
  refund_id: string | null;
  refunded_at: string | null;
  /** Webhook / confirmation events seen for this payment, for de-duplication and audit. */
  events: { event: string; id: string | null; at: string }[];
  created_at: string;
  updated_at: string;
}

// ── MRD (medical records department) ─────────────────────────────────────────

/** A named home a patient file can live in: a rack, an archive room, a nurse station, a doctor's cabin. */
export interface MrdLocationRow extends Row {
  id: number;
  hospital_id: number;
  name: string;
  /** MRD rack | Archive room | Operation theatre | Nurse station | Doctor cabin | Other */
  kind: string;
  code: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}

/** One physical patient file (folder of papers). `status` and `location_id` say where it is right now. */
export interface MrdFileRow extends Row {
  id: number;
  hospital_id: number;
  /** F/2026/00017 */
  file_no: string;
  patient_id: number;
  patient_name: string;
  patient_code: string;
  /** OPD | IPD */
  file_type: string;
  /** Available | Checked out | In transit | Archived */
  status: string;
  location_id: number | null;
  location_name: string;
  /** Where it goes back to on return / retrieve — normally the rack its UHID range belongs to. */
  home_location_id: number | null;
  holder_name: string | null;
  due_on: string | null;
  checked_out_at: string | null;
  archived_on: string | null;
  created_at: string;
  updated_at: string;
}

/** A ward or doctor asking MRD for a file. */
export interface MrdFileRequestRow extends Row {
  id: number;
  hospital_id: number;
  file_id: number;
  file_no: string;
  patient_id: number;
  patient_name: string;
  /** Routine | Urgent */
  urgency: string;
  /** Pending | Dispatched | Returned | Cancelled */
  status: string;
  requested_on: string;
  requested_by: string;
  /** Who the file is for (a person or a department). */
  requested_for: string;
  destination_id: number | null;
  destination_name: string;
  note: string;
  dispatched_at: string | null;
  dispatched_by: string | null;
  returned_at: string | null;
  returned_by: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
}

/** The trail of a file: every time it was created, handed out, brought back, moved or archived. */
export interface MrdFileMovementRow extends Row {
  id: number;
  hospital_id: number;
  file_id: number;
  file_no: string;
  /** Created | Checked out | Dispatched | Returned | Moved | Archived | Retrieved */
  action: string;
  from_location: string;
  to_location: string;
  holder_name: string | null;
  due_on: string | null;
  note: string;
  by_name: string;
  at: string;
  created_at: string;
  updated_at: string;
}

/** How long a class of documents is kept before it is flagged for review. */
export interface MrdRetentionPolicyRow extends Row {
  id: number;
  hospital_id: number;
  name: string;
  /** Clinical | Financial | KYC | Statutory */
  class: string;
  retention_years: number;
  /** Document categories this policy covers (lower-cased match). */
  categories: string[];
  /** What a reviewer is expected to do once due: Review | Destroy */
  action_after: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface MrdFolderRow extends Row {
  id: number;
  hospital_id: number;
  name: string;
  /** Clinical | Financial | KYC | Statutory | General */
  class: string;
  description: string;
  created_at: string;
  updated_at: string;
}

export interface MrdCodingDiagnosis {
  /** ICD-10-CM code, e.g. E03.9 */
  code: string;
  text: string;
}

/** A discharged admission waiting for its diagnosis and procedure codes (ICD-10) and a sign-off. */
export interface MrdCodingCaseRow extends Row {
  id: number;
  hospital_id: number;
  admission_id: number;
  admission_no: string;
  patient_id: number | null;
  patient_name: string;
  patient_code: string;
  doctor: string;
  admitted_on: string;
  /** Pending | In review | Deficient | Coded | Signed off */
  status: string;
  principal_dx_code: string;
  principal_dx_text: string;
  secondary_dx: MrdCodingDiagnosis[];
  procedures: MrdCodingDiagnosis[];
  coder_name: string | null;
  coded_at: string | null;
  signed_off_by: string | null;
  signed_off_at: string | null;
  queued_at: string;
  created_at: string;
  updated_at: string;
}

/** Something missing from the chart that stops it being coded or signed off. */
export interface MrdDeficiencyRow extends Row {
  id: number;
  hospital_id: number;
  case_id: number;
  kind: string;
  note: string;
  /** Open | Resolved */
  status: string;
  raised_by: string;
  raised_at: string;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * One line of a statutory register (birth, death). Entries are permanent: a correction is a new entry that
 * `amends_id` the old one, and the old one is marked `superseded_by`. Nothing is edited in place.
 */
export interface MrdRegisterEntryRow extends Row {
  id: number;
  hospital_id: number;
  /** birth | death */
  register: string;
  /** BR/2026/00001 */
  entry_no: string;
  entry_date: string;
  /** The register's own fields (mother's name, weight, cause of death…). */
  data: Record<string, string>;
  report_to: string;
  filed_by: string;
  filed_at: string;
  amends_id: number | null;
  superseded_by: number | null;
  created_at: string;
  updated_at: string;
}

/**
 * A consent / declaration form for a patient. It is made first (Draft), can be printed for signing on paper, or a
 * link is created for the patient to sign on a phone (Waiting) — the link's random token is the credential. A link
 * can be cancelled or expire and a new one made; a form signed on paper is recorded with its scanned copy.
 */
export interface SignatureRequestRow extends Row {
  id: number;
  hospital_id: number;
  patient_id: number | null;
  patient_name: string;
  patient_code: string;
  patient_phone: string;
  /** The OT file this consent was made from, if any. */
  ot_file_id?: number | null;
  /** Key of the form: a built-in one from consent-catalog.ts or `custom-…` for the hospital's own; blank for older rows. */
  template_key?: string;
  /** The form's wording in every language it has, as it was when this consent was made (placeholders filled in). */
  template_texts?: Record<string, { title: string; body: string }> | null;
  form_title: string;
  form_body: string;
  /** English | Hindi | Gujarati */
  language: string;
  /** Show / print the English text after the patient's language. */
  include_english?: boolean;
  /** The live link's token; null until a link is made. */
  token: string | null;
  /** Draft | Waiting | Signed | Refused | Cancelled  (Expired is Waiting past `expires_at`) */
  status: string;
  /** Who made the form. */
  sent_by: string;
  /** When the form was made. */
  sent_at: string;
  /** When the live link stops working; null until a link is made. */
  expires_at: string | null;
  link_sent_at?: string | null;
  /** qr | email | whatsapp | device */
  delivery?: string | null;
  opened_at?: string | null;
  signed_at: string | null;
  signer_name: string | null;
  signer_relation?: string | null;
  /** phone | paper */
  signed_via?: string | null;
  signed_language?: string | null;
  witness_name?: string | null;
  /** The scanned paper copy (a documents row). */
  signed_document_id?: number | null;
  /** PNG data URL of the drawn signature (phone signing). */
  signature_data: string | null;
  refused_reason: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
}

/** A consent form the hospital wrote itself (the built-in ones live in code). `{{patient_name}}`, `{{age}}` and `{{date}}` are filled in when a consent is made. */
export interface ConsentTemplateRow extends Row {
  id: number;
  hospital_id: number;
  /** custom-ab12cd34 */
  key: string;
  /** Title per language (English required). */
  titles: Record<string, string>;
  /** Body per language (English required). */
  bodies: Record<string, string>;
  /** surgery | anaesthesia | blood | high-risk — what it counts as in the OT checklist. */
  ot_role?: string | null;
  active: boolean;
  created_by: string;
  created_at: string;
  updated_at: string;
}

// ── CSSD ─────────────────────────────────────────────────────────────────────

export interface CssdSterilizerRow extends Row {
  id: number;
  hospital_id: number;
  name: string;
  /** One of STERILIZATION_METHODS. */
  method: string;
  location: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}

/** An instrument set that goes round and round: used → dirty → packed → in a cycle → sterile → issued → returned. */
export interface CssdSetRow extends Row {
  id: number;
  hospital_id: number;
  /** CS-00009 — for the life of the set. */
  set_no: string;
  name: string;
  type: string;
  department_id: number | null;
  department_name: string;
  instruments: { name: string; qty: number }[];
  usage_charge: number;
  /** Dirty | Packed | In cycle | Sterile | Issued  (a Sterile set past `sterile_until` reads as "Expired sterility") */
  status: string;
  packaging: string | null;
  sterile_until: string | null;
  last_cycle_id: number | null;
  times_processed: number;
  created_at: string;
  updated_at: string;
}

export interface CssdCycleRow extends Row {
  id: number;
  hospital_id: number;
  /** CC/26/00035 */
  cycle_no: string;
  sterilizer_id: number;
  sterilizer_name: string;
  method: string;
  started_at: string;
  started_by: string;
  set_ids: number[];
  temp_c: number;
  pressure_psi: number;
  exposure_min: number;
  /** pending | pass | fail */
  indicator: string;
  /** Running | Passed | Failed | Quarantined */
  status: string;
  result_by: string | null;
  result_at: string | null;
  note: string;
  created_at: string;
  updated_at: string;
}

/** A request for a set and, once fulfilled, its issue to a patient and return. */
export interface CssdIssueRow extends Row {
  id: number;
  hospital_id: number;
  /** CI/26/00001 — minted at issue. */
  issue_no: string | null;
  set_id: number;
  set_no: string;
  set_name: string;
  patient_id: number | null;
  patient_name: string;
  department_name: string;
  case_id: number | null;
  case_label: string;
  /** Requested | Issued | Returned | Cancelled */
  status: string;
  requested_at: string;
  requested_by: string;
  issued_at: string | null;
  issued_by: string | null;
  expected_back: string | null;
  returned_at: string | null;
  returned_by: string | null;
  investigate: boolean;
  return_note: string;
  charge: number;
  bill_number: string | null;
  created_at: string;
  updated_at: string;
}

/** A hospital's changes to the default shelf lives: { "Dry heat": { "Wrapped": 10 } }. */
export interface CssdSettingsRow extends Row {
  id: number;
  hospital_id: number;
  shelf_life: Record<string, Record<string, number>>;
  created_at: string;
  updated_at: string;
}

// ── HR ───────────────────────────────────────────────────────────────────────

export interface HrLeaveTypeRow extends Row {
  id: number;
  hospital_id: number;
  name: string;
  code: string;
  /** Days a person gets each calendar year; 0 on a type that is not paid means no limit. */
  days_per_year: number;
  paid: boolean;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface HrLeaveRequestRow extends Row {
  id: number;
  hospital_id: number;
  staff_id: number;
  staff_name: string;
  department: string;
  leave_type_id: number;
  type_name: string;
  type_code: string;
  paid: boolean;
  from_date: string;
  to_date: string;
  days: number;
  reason: string;
  /** Pending | Approved | Rejected | Cancelled */
  status: string;
  applied_by: string;
  applied_at: string;
  decided_by: string | null;
  decided_at: string | null;
  decision_note: string;
  created_at: string;
  updated_at: string;
}

export interface HrShiftRow extends Row {
  id: number;
  hospital_id: number;
  name: string;
  code: string;
  /** HH:MM, 24-hour */
  start: string;
  end: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}

/** One person's shift on one date. A person has at most one shift a day. */
export interface HrRosterRow extends Row {
  id: number;
  hospital_id: number;
  staff_id: number;
  work_date: string;
  shift_id: number;
  created_at: string;
  updated_at: string;
}

export interface HrSalaryRow extends Row {
  id: number;
  hospital_id: number;
  staff_id: number;
  basic: number;
  hra: number;
  allowances: number;
  pf_percent: number;
  prof_tax: number;
  other_deduction: number;
  updated_by: string;
  created_at: string;
  updated_at: string;
}

export interface HrPayrollRunRow extends Row {
  id: number;
  hospital_id: number;
  /** YYYY-MM */
  month: string;
  /** Draft | Finalized */
  status: string;
  staff_count: number;
  total_gross: number;
  total_net: number;
  created_by: string;
  finalized_by: string | null;
  finalized_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface HrPayslipRow extends Row {
  id: number;
  hospital_id: number;
  run_id: number;
  staff_id: number;
  staff_name: string;
  employee_no: string;
  role: string;
  department: string;
  month: string;
  month_days: number;
  paid_days: number;
  unpaid_leave_days: number;
  lop_adjust: number;
  absent_days: number;
  basic: number;
  hra: number;
  allowances: number;
  gross: number;
  pf: number;
  prof_tax: number;
  other_deduction: number;
  net_pay: number;
  created_at: string;
  updated_at: string;
}

/**
 * One entry of a Setup master (a service, a rate plan, a ward class…) or a configuration singleton. `kind` names the master
 * (see SETUP_KINDS in src/types/setup.ts); `data` holds the fields that master needs beyond code, name and active.
 */
export interface SetupRecordRow extends Row {
  id: number;
  hospital_id: number;
  kind: string;
  /** Short code, unique within a kind (empty for kinds without one). */
  code: string;
  name: string;
  active: boolean;
  sort_order: number;
  data: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

// ── Housekeeping ────────────────────────────────────────────────────────────

/** A cleaning job: a scheduled routine clean of a ward, a bed turnaround raised on discharge, or an ad hoc job. */
export interface HkTaskRow extends Row {
  id: number;
  hospital_id: number;
  /** "Routine clean" | "Bed turnaround" | "Ad hoc" */
  kind: string;
  /** "Scheduled" | "Discharge" | "Manual" */
  source: string;
  title: string;
  ward_id: number | null;
  ward: string;
  bed_id: number | null;
  location: string;
  assignee: string;
  notes: string;
  /** "Pending" | "In progress" | "Completed" | "Verified" */
  status: string;
  task_date: string;
  started_at: string | null;
  completed_at: string | null;
  completion_notes: string;
  verified_by: string;
  verified_at: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface HkLinenCategoryRow extends Row {
  id: number;
  hospital_id: number;
  name: string;
  unit: string;
  reorder_at: number;
  created_at: string;
  updated_at: string;
}

/** One movement of linen between the store, the wards, the soiled hold and the laundry. The balances are the sum of these. */
export interface HkLinenMoveRow extends Row {
  id: number;
  hospital_id: number;
  category_id: number;
  category: string;
  /** "new_stock" | "collect_soiled" | "send_laundry" | "receive_clean" | "issue_ward" | "discard" */
  kind: string;
  quantity: number;
  /** Where it left and where it went: "store" | "ward" | "soiled" | "laundry" | "" (outside / discarded). */
  from_bucket: string;
  to_bucket: string;
  ward_id: number | null;
  ward: string;
  notes: string;
  /** The category's balance in each bucket after the move. */
  from_balance: number | null;
  to_balance: number | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

// ── Dietary & kitchen ───────────────────────────────────────────────────────

export interface DietTypeRow extends Row {
  id: number;
  hospital_id: number;
  name: string;
  instructions: string;
  /** The meals this diet is served at by default: Breakfast, Lunch, Dinner, Snacks, Supplements. */
  meals: string[];
  active: boolean;
  created_at: string;
  updated_at: string;
}

/** What an admitted patient is to be fed: one live order per patient, changed by stopping it and raising another. */
export interface DietOrderRow extends Row {
  id: number;
  hospital_id: number;
  admission_id: number;
  patient_id: number | null;
  patient_name: string;
  patient_code: string;
  ward_id: number | null;
  ward: string;
  bed_id: number | null;
  bed: string;
  diet_type_id: number | null;
  diet_name: string;
  meals: string[];
  instructions: string;
  /** "Active" | "Stopped" */
  status: string;
  start_date: string;
  stopped_on: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

/** The kitchen's sheet for one ward on one day. */
export interface DietSheetRow extends Row {
  id: number;
  hospital_id: number;
  sheet_date: string;
  ward_id: number | null;
  ward: string;
  /** "Draft" | "Dispatched" | "Received" */
  status: string;
  generated_by: string;
  dispatched_at: string | null;
  dispatched_by: string;
  received_at: string | null;
  received_by: string;
  created_at: string;
  updated_at: string;
}

export interface DietSheetLineRow extends Row {
  id: number;
  hospital_id: number;
  sheet_id: number;
  order_id: number;
  meal: string;
  patient_name: string;
  patient_code: string;
  bed: string;
  diet_name: string;
  instructions: string;
  created_at: string;
  updated_at: string;
}

export interface CanteenItemRow extends Row {
  id: number;
  hospital_id: number;
  name: string;
  price: number;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface CanteenSaleRow extends Row {
  id: number;
  hospital_id: number;
  item_id: number;
  item: string;
  quantity: number;
  unit_price: number;
  total: number;
  /** "Staff" | "Attendant" | "Visitor" | "Patient" */
  buyer_type: string;
  buyer: string;
  sale_date: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

// ── Waste & infection control ───────────────────────────────────────────────

/** Biomedical waste put into a colour-coded bin on a ward. `category` is one of white | red | yellow | blue. */
export interface WasteCollectionRow extends Row {
  id: number;
  hospital_id: number;
  collected_on: string;
  collected_time: string;
  ward_id: number | null;
  ward: string;
  category: string;
  quantity_kg: number;
  bags: number;
  notes: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

/** A load handed to the authorised waste treatment vendor. */
export interface WasteDisposalRow extends Row {
  id: number;
  hospital_id: number;
  disposed_on: string;
  category: string;
  quantity_kg: number;
  vendor: string;
  manifest_no: string;
  vehicle: string;
  notes: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

/** A healthcare-associated infection (or outbreak signal) noticed on a ward. */
export interface IcEventRow extends Row {
  id: number;
  hospital_id: number;
  event_date: string;
  ward_id: number | null;
  ward: string;
  patient_name: string;
  patient_code: string;
  infection_type: string;
  organism: string;
  device_procedure: string;
  /** "Open" | "Resolved" */
  status: string;
  resolved_on: string | null;
  notes: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface HandHygieneAuditRow extends Row {
  id: number;
  hospital_id: number;
  audit_date: string;
  ward_id: number | null;
  ward: string;
  observed: number;
  compliant: number;
  auditor: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

// ── Training & tours ────────────────────────────────────────────────────────

/** One person's progress through one lesson. */
export interface TrainingProgressRow extends Row {
  id: number;
  hospital_id: number;
  user_id: number;
  user_name: string;
  role: string;
  lesson_id: string;
  /** "In progress" | "Completed" */
  status: string;
  /** The furthest step they have reached (1-based). */
  steps_seen: number;
  /** How many times they have finished it. */
  completions: number;
  started_at: string;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

/** One set of vitals taken at an OPD visit. A visit can have many; the visit row keeps the latest. */
export interface OpdVitalRow extends Row {
  id: number;
  hospital_id: number;
  visit_id: number;
  patient_id: number | null;
  recorded_at: string;
  bp_systolic: number | null;
  bp_diastolic: number | null;
  pulse: number | null;
  temperature: number | null;
  spo2: number | null;
  note: string;
  recorded_by: string;
  created_at: string;
  updated_at: string;
}

/** One vaccination in a patient's history. The date is given, or `date_unknown` says the exact date is not known. */
export interface PatientVaccinationRow extends Row {
  id: number;
  hospital_id: number;
  patient_id: number;
  vaccine: string;
  dose: string;
  given_on: string | null;
  date_unknown: boolean;
  approx_when: string;
  next_due: string | null;
  note: string;
  recorded_by: string;
  created_at: string;
  updated_at: string;
}

/** A combined bill as issued: the invoice number, who it was for and the statement itself (`snapshot`), kept so it can be traced later. */
export interface CombinedBillRow extends Row {
  id: number;
  hospital_id: number;
  invoice_no: string;
  patient_id: number;
  patient_name: string;
  period_from: string | null;
  period_to: string | null;
  bill_count: number;
  gross: number;
  discount: number;
  gst: number;
  total: number;
  paid: number;
  due: number;
  snapshot: unknown;
  created_by: string;
  created_at: string;
  updated_at: string;
}

/** One department's answer to "this patient is about to be discharged": cleared, or flagged with a bill still to pay. Re-asked (round + 1) after the patient pays. */
export interface IpdDischargeClearanceRow extends Row {
  id: number;
  hospital_id: number;
  admission_id: number;
  /** pharmacy | lab | radiology | bloodbank | ot | ambulance */
  department: string;
  /** "Pending" (waiting for the department) | "Cleared" | "Flagged" (a bill is still to be paid) */
  status: string;
  amount_due: number;
  note: string;
  round: number;
  requested_by: string;
  requested_at: string;
  responded_by: string;
  responded_at: string | null;
  created_at: string;
  updated_at: string;
}

/** One surgery's OT sheets for an admission: the case details, every filled box (with who and when) and the signatures. */
export interface OtFileRow extends Row {
  id: number;
  hospital_id: number;
  admission_id: number;
  patient_id: number | null;
  patient_name: string;
  uhid: string;
  ipd_no: string;
  ward: string;
  booking_id: number | null;
  /** OtCaseHeader from src/types/ot-sheets.ts. */
  header: Record<string, unknown>;
  /** "<sheet>:<field>" → { v, by, role, at, auto? } */
  entries: Record<string, { v: unknown; by: string; role: string; at: string; auto?: boolean }>;
  /** sign-off id → who signed */
  signoffs: Record<string, { by: string; byId: number; role: string; at: string }>;
  created_by: string;
  created_by_id: number | null;
  created_at: string;
  updated_at: string;
}


/**
 * The root-admin panel (see services/root-*.ts). Root admins are platform operators, kept apart from the hospitals' own `users`
 * so a hospital login can never become a root login. Hospitals that have no row in `hospital_controls` / `hospital_subscriptions`
 * behave exactly as before: every module on, no expiry.
 */
export interface RootAdminRow extends Row {
  id: number;
  email: string;
  name: string;
  /** scrypt hash (auth/password.ts); the password itself only ever comes from the environment or the sign-in form. */
  password_hash: string;
  status: string;
  /** Base32 TOTP secret once two-step sign-in is switched on; empty until then. */
  totp_secret: string;
  /** Bumped to sign this admin out everywhere (password or 2-step change, "sign out all"). */
  token_version: number;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface HospitalControlRow extends Row {
  id: number;
  hospital_id: number;
  /** module key -> on/off. A module that is missing from the map is on. */
  modules: Record<string, boolean>;
  /** Shown to the hospital's staff while the hospital is disabled. */
  disabled_reason: string;
  disabled_at: string | null;
  disabled_by: string;
  created_at: string;
  updated_at: string;
}

export interface HospitalSubscriptionRow extends Row {
  id: number;
  hospital_id: number;
  plan: string;
  /** "monthly" | "quarterly" | "half-yearly" | "yearly" */
  cycle: string;
  /** Rupees per cycle, before GST. */
  amount: number;
  /** YYYY-MM-DD, the last day the subscription covers. */
  expires_on: string;
  /** Days after expiry before the hospital is blocked (only when `enforce`). */
  grace_days: number;
  /** When true a hospital past expiry + grace is blocked automatically; when false it is only flagged. */
  enforce: boolean;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface HospitalPaymentRow extends Row {
  id: number;
  hospital_id: number;
  /** The invoice (platform_bills) this payment settles, when there is one. */
  bill_id: number | null;
  bill_number: string;
  /** "payment" | "renewal" */
  kind: string;
  amount: number;
  paid_on: string;
  method: string;
  reference: string;
  period_from: string;
  period_to: string;
  recorded_by: string;
  created_at: string;
  updated_at: string;
}
