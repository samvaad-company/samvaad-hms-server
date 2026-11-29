import { mobile } from "@/mobile/gateway";
import { listPrescriptions } from "@/mobile/medicines-service";

/** App: the patient's prescriptions (the hospital's own, drafts not shown). */
export const GET = mobile(async ({ patient }) => ({ prescriptions: await listPrescriptions(patient) }));
