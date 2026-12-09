/**
 * The HMS modules a hospital can be given or denied, in one place for the API server (which refuses a disabled module's routes),
 * the staff app (which hides its menu items) and the root-admin panel (which shows the toggles, fed by the server).
 *
 * `api` lists the first path segment of each `/api/<segment>/...` route group the module owns; `mobile` the same for the patient
 * app (`/m/api/<segment>/...`); `nav` the sidebar links it owns. Anything not listed here (patients, doctors, staff, setup, admin,
 * audit, notifications, the dashboard, sign-in) is core and always on. Modules default to ON, so a hospital nobody has configured
 * keeps working exactly as before.
 */
export interface HmsModule {
  key: string;
  label: string;
  description: string;
  group: "Clinical" | "Diagnostics" | "Money" | "Operations" | "People & engagement" | "Platform";
  api: string[];
  mobile?: string[];
  nav: string[];
}

export const HMS_MODULES: HmsModule[] = [
  { key: "opd", label: "OPD", group: "Clinical", description: "Out-patient queue, tokens and visits.", api: ["opd"], nav: ["/opd"] },
  { key: "appointments", label: "Appointments", group: "Clinical", description: "Doctor slots, bookings and doctor schedules (also the patient app's booking).", api: ["appointments"], mobile: ["appointments"], nav: ["/appointments", "/my-schedule"] },
  { key: "prescriptions", label: "Prescriptions", group: "Clinical", description: "Writing and printing prescriptions.", api: ["prescriptions"], nav: ["/prescriptions"] },
  { key: "teleconsult", label: "Video consults", group: "Clinical", description: "Tele-consultation bookings and payments.", api: ["teleconsult"], nav: ["/teleconsult"] },
  { key: "ipd", label: "IPD", group: "Clinical", description: "In-patient admissions, beds and wards, case files and discharge.", api: ["ipd", "beds", "wards", "casefile", "casefile-order", "discharge-summaries"], nav: ["/ipd", "/beds", "/case-files", "/discharge-summaries", "/clearances"] },
  { key: "nursing", label: "Nursing", group: "Clinical", description: "Nurse station, nurse tasks and ward checklists.", api: ["nurse-tasks"], nav: ["/nurse-station", "/nurse-tasks", "/checklists"] },
  { key: "ot", label: "Operation theatre", group: "Clinical", description: "OT schedule, rooms, equipment and OT sheets.", api: ["ot"], nav: ["/ot", "/ot-checklists"] },
  { key: "blood-bank", label: "Blood bank", group: "Clinical", description: "Donors, units, cross-match and transfusions.", api: ["blood-bank"], nav: ["/blood-bank"] },
  { key: "records", label: "Birth & death records", group: "Clinical", description: "Birth and death registers.", api: ["records"], nav: ["/records"] },

  { key: "pharmacy", label: "Pharmacy", group: "Diagnostics", description: "Pharmacy stock, sales and dispensing.", api: ["pharmacy"], nav: ["/pharmacy", "/pharmacy/dispense"] },
  { key: "lab", label: "Laboratory", group: "Diagnostics", description: "Lab orders, results and partner lab links.", api: ["lab", "lab-centers", "lab-links"], nav: ["/lab"] },
  { key: "radiology", label: "Radiology", group: "Diagnostics", description: "Imaging orders, reports and partner centre links.", api: ["radiology", "radiology-centers", "radiology-links"], nav: ["/radiology"] },

  { key: "billing", label: "Billing", group: "Money", description: "Patient bills and payments (also the patient app's bills).", api: ["billing"], mobile: ["bills"], nav: ["/billing"] },
  { key: "finance", label: "Income & expense", group: "Money", description: "The hospital's own income and expense books.", api: ["finance"], nav: ["/finance"] },
  { key: "insurance", label: "TPA / insurance", group: "Money", description: "TPA, pre-authorisation, claim forms and payer contracts.", api: ["tpa", "preauth", "claim-forms", "payer-contracts"], nav: ["/tpa", "/preauth", "/claim-forms"] },
  { key: "loyalty", label: "Loyalty", group: "Money", description: "Loyalty points and adjustments.", api: ["loyalty"], nav: ["/loyalty"] },

  { key: "mrd", label: "Medical records (MRD)", group: "Operations", description: "File tracking, documents and MRD coding.", api: ["mrd", "documents"], nav: ["/file-tracking", "/documents", "/mrd", "/mrd-checklist"] },
  { key: "cssd", label: "CSSD & waste", group: "Operations", description: "Sterile supply and biomedical waste.", api: ["cssd", "waste"], nav: ["/cssd", "/waste"] },
  { key: "housekeeping", label: "Housekeeping", group: "Operations", description: "Housekeeping tasks and linen.", api: ["housekeeping"], nav: ["/housekeeping"] },
  { key: "dietary", label: "Dietary", group: "Operations", description: "Diet sheets and canteen.", api: ["dietary"], nav: ["/dietary"] },
  { key: "ambulance", label: "Ambulance", group: "Operations", description: "Ambulance dispatch and trips.", api: ["ambulance"], nav: ["/ambulance"] },
  { key: "inventory", label: "Inventory", group: "Operations", description: "General stores and purchase.", api: ["inventory"], nav: ["/inventory"] },
  { key: "tasks", label: "Task board", group: "Operations", description: "Assigning and tracking tasks between staff.", api: ["tasks"], nav: ["/tasks"] },

  { key: "hr", label: "HR & attendance", group: "People & engagement", description: "Leave, roster, payroll and attendance.", api: ["hr", "attendance"], nav: ["/hr", "/hr/leave", "/hr/roster", "/hr/payroll", "/attendance", "/attendance-kiosk"] },
  { key: "team-chat", label: "Staff messages", group: "People & engagement", description: "Staff chat.", api: ["team-chat"], nav: ["/messages"] },
  { key: "enquiries", label: "Enquiries & follow-ups", group: "People & engagement", description: "Enquiry desk and patient follow-ups.", api: ["enquiries", "followups"], nav: ["/enquiries", "/followups"] },
  { key: "awareness", label: "Awareness", group: "People & engagement", description: "Health awareness events and campaigns.", api: ["awareness"], nav: ["/awareness"] },
  { key: "training", label: "Training", group: "People & engagement", description: "Staff training lessons.", api: ["training"], nav: ["/training"] },
  { key: "whatsapp", label: "WhatsApp", group: "People & engagement", description: "WhatsApp messaging and the bot.", api: ["whatsapp"], nav: ["/whatsapp"] },

  { key: "ai", label: "KAYA AI", group: "Platform", description: "AI chat assistant and the consultation scribe.", api: ["chat", "scribe"], nav: ["/ai", "/ai-monitor"] },
  { key: "analytics", label: "Analytics & reports", group: "Platform", description: "Analytics dashboards and reports.", api: ["analytics", "reports"], nav: ["/analytics", "/reports"] },
];

const BY_API = new Map<string, HmsModule>();
const BY_MOBILE = new Map<string, HmsModule>();
for (const m of HMS_MODULES) {
  for (const a of m.api) BY_API.set(a, m);
  for (const a of m.mobile ?? []) BY_MOBILE.set(a, m);
}

export const MODULE_KEYS: string[] = HMS_MODULES.map((m) => m.key);
export const moduleByKey = (key: string): HmsModule | undefined => HMS_MODULES.find((m) => m.key === key);

/** The module that owns `/api/<segment>/…` (or, with `mobile`, `/m/api/<segment>/…`), or undefined for core routes. */
export function moduleForApiSegment(segment: string, mobile = false): HmsModule | undefined {
  return (mobile ? BY_MOBILE : BY_API).get(segment);
}

/** The module that owns a sidebar link, or undefined for links that are always shown. The longest matching link wins. */
export function moduleForNav(href: string): HmsModule | undefined {
  let best: { m: HmsModule; len: number } | undefined;
  for (const m of HMS_MODULES) {
    for (const n of m.nav) {
      if ((href === n || href.startsWith(n + "/")) && (!best || n.length > best.len)) best = { m, len: n.length };
    }
  }
  return best?.m;
}
