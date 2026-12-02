/**
 * Checks the Firebase ID token the app got after "Continue with Google" / "Continue with Apple".
 * The email always comes from this verified token, never from the app.
 *
 * Checked: signature, audience and issuer (the Firebase project of the server's service account), expiry, revocation, the sign-in provider
 * (google.com / apple.com, narrowed to the endpoint used), `email_verified`, and that the sign-in itself happened in the last 5 minutes.
 */
import { getAdminAuth } from "@/services/firebase-admin";
import { logger } from "@/lib/logger";
import { CodedError } from "@/mobile/gateway";

export interface VerifiedIdentity { uid: string; email: string; name: string; provider: string }
export type IdTokenVerifier = (idToken: string) => Promise<{ uid: string; email?: string; emailVerified?: boolean; name?: string; provider?: string; authTime?: number }>;

const MAX_SIGN_IN_AGE_S = 5 * 60;
let override: IdTokenVerifier | null = null;
/** Tests only: stands in for Firebase (nothing in the HTTP API or the environment can call this). */
export function setIdTokenVerifier(v: IdTokenVerifier | null): void { override = v; }

export const allowedProviders = (): string[] => (process.env.MOBILE_ALLOWED_PROVIDERS ?? "google.com,apple.com").split(",").map((p) => p.trim().toLowerCase()).filter(Boolean);

const invalid = () => new CodedError(400, "TOKEN_INVALID", "Google sign-in could not be verified. Please try again.");

async function firebaseVerify(idToken: string): ReturnType<IdTokenVerifier> {
  const auth = await getAdminAuth();
  if (!auth) throw new CodedError(503, "EMAIL_NOT_CONFIGURED", "Sign-in isn't set up yet. Please try again later.");
  try {
    const t = await auth.verifyIdToken(idToken, true);
    return { uid: t.uid, email: t.email, emailVerified: t.email_verified, name: typeof t.name === "string" ? t.name : "", provider: t.firebase?.sign_in_provider, authTime: t.auth_time };
  } catch (err) {
    logger.warn("mobile.identity.token_rejected", { reason: (err as { code?: string }).code ?? "unknown" });
    throw invalid();
  }
}

/** `only` narrows the provider to the endpoint used (/auth/google → google.com, /auth/apple → apple.com). */
export async function verifyIdentityToken(idToken: unknown, only: string): Promise<VerifiedIdentity> {
  if (typeof idToken !== "string" || idToken.length < 20 || idToken.length > 6000) throw new CodedError(400, "INVALID_REQUEST", "Something went wrong with sign-in. Please try again.");
  let t: Awaited<ReturnType<IdTokenVerifier>>;
  try { t = await (override ?? firebaseVerify)(idToken); }
  catch (err) { throw err instanceof CodedError ? err : invalid(); }
  const provider = String(t.provider ?? "").toLowerCase();
  if (!t.uid || provider !== only || !allowedProviders().includes(provider)) throw invalid();
  if (typeof t.authTime !== "number" || Date.now() / 1000 - t.authTime > MAX_SIGN_IN_AGE_S || t.authTime > Date.now() / 1000 + 60) throw invalid();
  const email = String(t.email ?? "").trim().toLowerCase();
  if (!email || t.emailVerified !== true) throw new CodedError(403, "EMAIL_NOT_VERIFIED", "Your email isn't verified.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160) throw invalid();
  return { uid: t.uid, email, name: String(t.name ?? "").trim().slice(0, 100), provider };
}
