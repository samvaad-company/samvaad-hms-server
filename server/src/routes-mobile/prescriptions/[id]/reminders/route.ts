import { mobile, jsonBody, idOf } from "@/mobile/gateway";
import { getPlan, setPlan } from "@/mobile/medicines-service";

/** App: the medicine reminder plan of a prescription (breakfast, lunch and dinner times), and setting it ({ breakfastTime, lunchTime, dinnerTime } as HH:mm). */
export const GET = mobile(async ({ patient, params }) => ({ plan: await getPlan(patient, idOf(params.id)) }));
export const POST = mobile(async ({ req, patient, params }) => { await setPlan(patient, idOf(params.id), await jsonBody(req)); return {}; });
