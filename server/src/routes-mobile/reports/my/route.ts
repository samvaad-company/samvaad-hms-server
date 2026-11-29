import { mobile } from "@/mobile/gateway";
import { allReports } from "@/mobile/reports-adapter";

/** App (older screen): the reports the patient uploaded themselves. */
export const GET = mobile(async ({ patient }) => ({ reports: await allReports(patient.id, true) }));
