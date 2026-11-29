import { mobile, jsonBody, reply, idOf } from "@/mobile/gateway";
import { phoneFromProof, chooseProfile } from "@/mobile/auth-service";

/** App: pick one of the profiles on the verified phone. Body { patientId }. */
export const POST = mobile(async ({ req }) => {
  const phone = await phoneFromProof(req);
  return reply(await chooseProfile(phone, idOf((await jsonBody(req)).patientId)));
}, { auth: false });
