import { mobile, jsonBody, reply } from "@/mobile/gateway";
import { verifyOtp, PROOF_COOKIE } from "@/mobile/auth-service";

/**
 * App: check the code. Body { phone, otp }. Answers one of: no patient yet (patientFound false), several profiles on this phone
 * (multipleProfiles true, patients[]), or signed in (patient, token). When the phone is verified but the patient still has to
 * register or choose a profile, registrationProof is returned (and set as a cookie) for the next call.
 */
export const POST = mobile(async ({ req }) => {
  const b = await jsonBody(req);
  const { body, proof } = await verifyOtp(b.phone, b.otp);
  const res = reply({ ...body, ...(proof ? { registrationProof: proof } : {}) });
  if (proof) res.cookies.set({ name: PROOF_COOKIE, value: proof, httpOnly: true, sameSite: "lax", maxAge: 15 * 60, path: "/" });
  return res;
}, { auth: false });
