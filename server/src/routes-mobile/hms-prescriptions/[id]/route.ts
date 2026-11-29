import { mobile, idOf } from "@/mobile/gateway";
import { portalPrescription } from "@/services/portal-prescriptions-service";

/** App: one prescription as the data for the half prescription. ?lang=English|Hindi|Gujarati. Never includes the examination, history or internal notes. */
export const GET = mobile(async ({ patient, params, url }) => ({ ...(await portalPrescription(idOf(params.id), patient.id, url.searchParams.get("lang"))) }));
