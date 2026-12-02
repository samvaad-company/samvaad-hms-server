/** The HTTP handlers of the Google / Apple email-code sign-in (see identity-login.ts). The route files only point at these. */
import { type ApiRequest } from "@/http/web";
import { mobile, jsonBody, reply, idOf, type MobileCtx } from "@/mobile/gateway";
import { startLogin, resendCode, verifyCode, identityProof, registerWithProof, chooseWithProof, proofRequired } from "@/mobile/identity-login";
import { PROOF_COOKIE, phoneFromProof, phoneLoginEnabled, registerPatient, chooseProfile } from "@/mobile/auth-service";

/** The caller's address as the reverse proxy saw it: the LAST x-forwarded-for entry is the one the proxy added (earlier ones can be forged by the caller). */
function clientIp(req: ApiRequest): string {
  const xff = (req.headers.get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return xff[xff.length - 1] ?? req.headers.get("x-real-ip") ?? "";
}

/** A result that may carry the proof for the next step: returned in the body, a header, and an HttpOnly cookie (15 minutes). */
function withProof(body: Record<string, unknown>, proof: string | null) {
  const res = reply({ ...body, ...(proof ? { registrationProof: proof } : {}) });
  if (proof) {
    res.headers.set("x-registration-proof", proof);
    res.cookies.set({ name: PROOF_COOKIE, value: proof, httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 15 * 60, path: "/" });
  }
  return res;
}

export const start = (provider: "google.com" | "apple.com") => mobile(async ({ req }: MobileCtx) => {
  const b = await jsonBody(req);
  const out = await startLogin({ idToken: b.idToken, deviceId: b.deviceId, clientIp: clientIp(req) }, provider);
  return withProof(out.body, out.proof);
}, { auth: false });

export const resend = mobile(async ({ req }: MobileCtx) => reply(await resendCode((await jsonBody(req)).challengeId)), { auth: false });

export const verify = mobile(async ({ req }: MobileCtx) => {
  const b = await jsonBody(req);
  const out = await verifyCode(b.challengeId, b.otp);
  return withProof(out.body, out.proof);
}, { auth: false });

/** register: an email proof (Google / Apple) or, while phone sign-in is on, a phone proof. */
export const register = mobile(async ({ req }: MobileCtx) => {
  const proof = await identityProof(req);
  const body = await jsonBody(req);
  if (proof) return reply(await registerWithProof(proof, body), 201);
  if (!phoneLoginEnabled()) throw proofRequired();
  return reply(await registerPatient(await phoneFromProof(req), body), 201);
}, { auth: false });

export const choose = mobile(async ({ req }: MobileCtx) => {
  const proof = await identityProof(req);
  const id = idOf((await jsonBody(req)).patientId);
  if (proof) return reply(await chooseWithProof(proof, id));
  if (!phoneLoginEnabled()) throw proofRequired();
  return reply(await chooseProfile(await phoneFromProof(req), id));
}, { auth: false });
