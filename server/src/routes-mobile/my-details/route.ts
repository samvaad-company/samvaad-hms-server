import { mobile } from "@/mobile/gateway";
import { portalProfile } from "@/services/portal-profile-service";

/** App: the patient's own details. */
export const GET = mobile(async ({ patient }) => ({ ...(await portalProfile(patient.id)) }));
