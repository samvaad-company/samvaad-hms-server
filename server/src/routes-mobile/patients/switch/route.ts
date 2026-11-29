import { mobile, jsonBody, reply, idOf } from "@/mobile/gateway";
import { chooseProfile, patientsByPhone } from "@/mobile/auth-service";
import { NotFoundError } from "@/lib/errors";

/** App: switch to another profile on the same phone. Body { patientId }. Returns the new token. 404 when it is not one of this phone's profiles. */
export const POST = mobile(async ({ req, phone, patient }) => {
  const want = idOf((await jsonBody(req)).patientId);
  const mine = await patientsByPhone(phone || patient.phone);
  if (!mine.some((p) => p.id === want)) throw new NotFoundError("Profile");
  return reply(await chooseProfile(phone || patient.phone, want));
});
