import { mobile } from "@/mobile/gateway";
import { history } from "@/mobile/extras-service";

/** App: the patient's visits, admissions, appointments, prescriptions and tests, newest first. */
export const GET = mobile(async ({ patient }) => ({ history: await history(patient) }));
