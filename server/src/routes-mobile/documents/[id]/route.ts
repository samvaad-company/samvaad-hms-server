import { mobile } from "@/mobile/gateway";
import { portalDeleteUpload } from "@/services/portal-records-service";

/** App: remove the patient's own upload, only while it is still waiting for the hospital (id 12 or doc-12). */
export const DELETE = mobile(async ({ patient, params }) => { await portalDeleteUpload(params.id, patient.id); return {}; });
