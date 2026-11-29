import { mobile, jsonBody } from "@/mobile/gateway";
import { saveFcmToken } from "@/mobile/extras-service";

/** App: register this phone for push notifications. Body { token } (the device token, at least 20 characters). */
export const POST = mobile(async ({ req, patient }) => { await saveFcmToken(patient, (await jsonBody(req)).token); return {}; });
