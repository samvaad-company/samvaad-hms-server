import { mobile, jsonBody, replyCreated } from "@/mobile/gateway";
import { phoneFromProof, registerPatient } from "@/mobile/auth-service";

/** App: register a new patient at a hospital. Needs the verified-phone proof. Body { name, age, gender, email?, bloodGroup?, address?, city?, state?, pincode?, hospitalId }. */
export const POST = mobile(async ({ req }) => {
  const phone = await phoneFromProof(req);
  return replyCreated(await registerPatient(phone, await jsonBody(req)));
}, { auth: false });
