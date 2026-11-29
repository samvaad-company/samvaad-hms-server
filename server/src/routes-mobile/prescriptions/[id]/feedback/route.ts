import { mobile, jsonBody, idOf } from "@/mobile/gateway";
import { sendFeedback } from "@/mobile/medicines-service";

/** App: how the patient is feeling on this prescription. Body { feeling: "great" | "okay" | "not_well", notes? (up to 1000) }. */
export const POST = mobile(async ({ req, patient, params }) => { await sendFeedback(patient, idOf(params.id), await jsonBody(req)); return {}; });
