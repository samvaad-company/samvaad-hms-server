import { mobile, patientView } from "@/mobile/gateway";

/** App: the signed-in patient. */
export const GET = mobile(async ({ patient }) => ({ patient: await patientView(patient) }));
