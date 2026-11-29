import { mobile } from "@/mobile/gateway";
import { allReports } from "@/mobile/reports-adapter";

/** App (older screen): all of the patient's reports. */
export const GET = mobile(async ({ patient }) => ({ reports: await allReports(patient.id, false) }));
