import { mobile } from "@/mobile/gateway";
import { portalDeleteUpload } from "@/services/portal-records-service";

/** App (older screen): remove the patient's own upload while it is still waiting for the hospital. */
export const DELETE = mobile(async ({ patient, params }) => { await portalDeleteUpload(params.id, patient.id); return {}; });
