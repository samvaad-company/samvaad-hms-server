/**
 * Patient mobile app sign-in with a Google or Apple account plus a code emailed to the account's verified address.
 *
 *   POST /auth/google | /auth/apple  { idToken }       verify the Firebase ID token, email a 6-digit code        → startLogin
 *   POST /auth/google/resend         { challengeId }   a new code for the same sign-in                           → resendCode
 *   POST /auth/google/verify         { challengeId, otp }  check the code → signed in / choose profile / register → verifyCode
 *   POST /auth/register, /auth/choose-profile          carry the proof this module issues                        → registerWithProof, chooseWithProof
 *
 * Security rules kept here: the email comes only from the verified token; the code is random, stored only as a salted hash, lasts 5 minutes,
 * is single use and locks after 5 wrong tries; every counter is updated under a lock so parallel guesses cannot beat the limit; the reply to
 * "start" is the same whether or not a patient exists; the proof (15 minutes) is bound to the account it was issued for and has its own signing
 * purpose, so a phone proof or a login token can never stand in for it; nothing logs a code, a token or a full email.
 * Accounts are matched to patients through a stored link (uid → patient ids), else by the patient's email; never by name or phone.
 */
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { patientsRepo } from "@/repositories";
import { type PatientRow } from "@/db/tables";
import { getConfig } from "@/config/env";
import { logger } from "@/lib/logger";
import { withKeyLocks } from "@/lib/key-lock";
import { signPayload, verifyPayload } from "@/auth/session";
import { audit } from "@/services/audit";
import { readCookie } from "@/http/request-context";
import { delRec, getRec, putRec } from "@/mobile/store";
import { CodedError, firstProblem, issueLoginToken, patientView } from "@/mobile/gateway";
import { ValidationError } from "@/lib/errors";
import { verifyIdentityToken, type VerifiedIdentity } from "@/mobile/identity-verifier";
import { emailMode, sendCodeEmail } from "@/mobile/email-sender";
import { appActor, createAppPatient, PROOF_COOKIE } from "@/mobile/auth-service";

const CODE_MINUTES = 5;
const MAX_TRIES = 5;
const MAX_RESENDS = 3;
const RESEND_GAP_S = 30;
const EMAIL_CODES = { max: 5, windowMs: 15 * 60_000 };
const STARTS_PER_CLIENT = { max: 20, windowMs: 60 * 60_000 };
const PROOF_PURPOSE = "mobile-reg-id";
const OFF = new Set(["false", "0", "no", "off"]);

const sha = (v: string) => createHash("sha256").update(v).digest("hex").slice(0, 40);
const codeHash = (salt: string, code: string) => createHmac("sha256", getConfig().sessionSecret).update(`mobile-email-otp:${salt}:${code}`).digest("hex");
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
export const maskEmail = (email: string) => { const [u = "", d = ""] = email.split("@"); return `${u.slice(0, 1)}***@${d}`; };
export const emailOtpRequired = () => !OFF.has((process.env.EMAIL_OTP_REQUIRED ?? "").trim().toLowerCase());

const START_FAILED = () => new CodedError(400, "OTP_INVALID", "That code is incorrect or has expired. Please try again.");

// ── limits ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Counts one hit against `key` inside the window, or refuses with 429. */
async function hit(key: string, max: number, windowMs: number): Promise<void> {
  await withKeyLocks([`gl-rate:${key}`], async () => {
    const now = Date.now();
    const have = await getRec("gl-rate", null, key);
    const hits = ((have?.data.hits as number[] | undefined) ?? []).filter((t) => now - t < windowMs);
    if (hits.length >= max) throw new CodedError(429, "RATE_LIMITED", "Too many attempts. Please wait a few minutes and try again.");
    await putRec("gl-rate", null, key, { hits: [...hits, now] });
  });
}

// ── test accounts (fixed code, no email) ───────────────────────────────────────────────────────────────────────────────────────────

let testStamp: string | null = null;
let testCodes = new Map<string, string>();
/** email → fixed code from MOBILE_TEST_EMAILS="email:code,email:code" (code = 6 digits). Malformed entries are skipped (logged by position only); in production more than 5 entries turns it all off. */
function testEmails(): Map<string, string> {
  const raw = process.env.MOBILE_TEST_EMAILS ?? "";
  const prod = getConfig().isProduction;
  const stamp = `${prod}|${raw}`;
  if (stamp === testStamp) return testCodes;
  testStamp = stamp; testCodes = new Map();
  const entries = raw.split(",").map((e) => e.trim()).filter(Boolean);
  if (prod && entries.length > 5) { logger.error("mobile.test_login.disabled", { reason: "more than 5 entries in production" }); return testCodes; }
  entries.forEach((entry, i) => {
    const at = entry.lastIndexOf(":");
    const email = at > 0 ? entry.slice(0, at).trim().toLowerCase() : "";
    const code = at > 0 ? entry.slice(at + 1).trim() : "";
    if (!/^[^\s@:]+@[^\s@:]+\.[^\s@:]+$/.test(email) || !/^[0-9]{6}$/.test(code) || testCodes.has(email)) { logger.warn("mobile.test_login.entry_ignored", { position: i + 1 }); return; }
    testCodes.set(email, code);
  });
  return testCodes;
}
/** The fixed code for this account, only if it is listed and every patient it would sign in as is marked `is_test` (at least one). */
async function fixedCodeFor(uid: string, email: string): Promise<string | null> {
  const code = testEmails().get(email);
  if (!code) return null;
  const patients = await patientsFor(uid, email);
  return patients.length > 0 && patients.every((p) => p.is_test === true) ? code : null;
}

// ── who this account is ────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The patients this account may sign in as: its stored link first, otherwise the patients with this email. */
async function patientsFor(uid: string, email: string): Promise<PatientRow[]> {
  const link = await getRec("identity", null, uid);
  const linked: PatientRow[] = [];
  for (const id of ((link?.data.patientIds as number[] | undefined) ?? [])) {
    const p = (await patientsRepo.getRow(id)) as PatientRow | null;
    if (p) linked.push(p);
  }
  if (linked.length) return linked.sort((a, b) => a.id - b.id);
  const { rows } = await patientsRepo.listRows({ unpaged: true, filters: [{ column: "email", op: "ilike", value: email }] } as never);
  return (rows as PatientRow[]).filter((p) => String(p.email ?? "").trim().toLowerCase() === email).sort((a, b) => a.id - b.id);
}

async function link(identity: VerifiedIdentity, patientIds: number[]): Promise<void> {
  await withKeyLocks([`gl-link:${identity.uid}`], async () => {
    const have = await getRec("identity", null, identity.uid);
    const ids = [...new Set([...(((have?.data.patientIds as number[] | undefined) ?? [])), ...patientIds])];
    const now = new Date().toISOString();
    await putRec("identity", null, identity.uid, { provider: identity.provider, email: identity.email, patientIds: ids, createdAt: have?.data.createdAt ?? now, lastLoginAt: now });
  });
}

const proofFor = async (uid: string, email: string, cand: number[]) => (await signPayload(PROOF_PURPOSE, { uid, email, cand }, 15 * 60)).token;

async function auditLogin(p: PatientRow, identity: Pick<VerifiedIdentity, "email" | "provider">, via = "mobile-google") {
  await audit(appActor(p.hospital_id), "login", "patient", p.id, { via, provider: identity.provider, email: maskEmail(identity.email) });
}

/** The three results the app already handles: signed in, choose a profile, or register. */
async function finish(identity: VerifiedIdentity, fixed: boolean) {
  const patients = await patientsFor(identity.uid, identity.email);
  if (patients.length === 0) return { body: { patientFound: false, email: identity.email, name: identity.name }, proof: await proofFor(identity.uid, identity.email, []) };
  await link(identity, patients.map((p) => p.id));
  if (fixed) logger.warn("mobile.test_login.used", { email: maskEmail(identity.email), patientIds: patients.map((p) => p.id) });
  if (patients.length > 1) return { body: { patientFound: true, multipleProfiles: true, patients: await Promise.all(patients.map(patientView)) }, proof: await proofFor(identity.uid, identity.email, patients.map((p) => p.id)) };
  const patient = patients[0];
  await auditLogin(patient, identity, fixed ? "mobile-test-login" : "mobile-google");
  return { body: { patientFound: true, multipleProfiles: false, patient: await patientView(patient), token: await issueLoginToken(patient, patient.phone ?? "", { googleUid: identity.uid }) }, proof: null };
}

// ── the email code ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const newCode = () => String(randomInt(100000, 1000000));

/** Stores a fresh code in the challenge and emails it (or, for a test account, stores the fixed code and sends nothing). Returns devOtp in dev mode only. */
async function issueCode(challengeId: string, base: Record<string, unknown>): Promise<{ devOtp?: string }> {
  const email = String(base.email), uid = String(base.uid);
  const fixed = await fixedCodeFor(uid, email);
  const code = fixed ?? newCode();
  const salt = randomBytes(16).toString("hex");
  const now = Date.now();
  await putRec("challenge", null, challengeId, { ...base, salt, hash: codeHash(salt, code), fixed: !!fixed, expiresAt: now + CODE_MINUTES * 60_000, attempts: 0, lastSentAt: now });
  if (fixed) return {};
  try {
    const sent = await sendCodeEmail(email, code, CODE_MINUTES);
    return sent ? {} : { devOtp: code };
  } catch {
    throw new CodedError(502, "EMAIL_SEND_FAILED", "We couldn't send the code just now. Please try again in a moment.");
  }
}

const timing = { expiresInSeconds: CODE_MINUTES * 60, resendAfterSeconds: RESEND_GAP_S };

/** Step 1: the app sends the Firebase ID token. `only` is "google.com" or "apple.com" (the endpoint used). */
export async function startLogin(input: { idToken: unknown; deviceId?: unknown; clientIp: string }, only: string) {
  const device = typeof input.deviceId === "string" && input.deviceId.length <= 100 ? input.deviceId : "";
  await hit(`ip:${sha(input.clientIp || "unknown")}`, STARTS_PER_CLIENT.max, STARTS_PER_CLIENT.windowMs);
  if (device) await hit(`dev:${sha(device)}`, STARTS_PER_CLIENT.max, STARTS_PER_CLIENT.windowMs);
  const identity = await verifyIdentityToken(input.idToken, only);

  if (!emailOtpRequired()) { // EMAIL_OTP_REQUIRED=false: the verified Google/Apple account alone signs in
    const out = await finish(identity, false);
    return { body: out.body, proof: out.proof };
  }
  const isFixed = (await fixedCodeFor(identity.uid, identity.email)) !== null;
  if (!isFixed && !emailMode()) throw new CodedError(503, "EMAIL_NOT_CONFIGURED", "Sign-in by email isn't set up yet. Please try again later.");
  await hit(`email:${sha(identity.email)}`, EMAIL_CODES.max, EMAIL_CODES.windowMs);

  const challengeId = `c_${randomBytes(16).toString("hex")}`;
  const sent = await withKeyLocks([`gl-uid:${identity.uid}`], async () => {
    const previous = await getRec("gl-uid", null, identity.uid);
    const oldId = previous?.data.challengeId as string | undefined;
    if (oldId) { const old = await getRec("challenge", null, oldId); if (old) await delRec(old.id); } // an earlier unused sign-in stops working
    const out = await issueCode(challengeId, { uid: identity.uid, email: identity.email, name: identity.name, provider: identity.provider, resends: 0 });
    await putRec("gl-uid", null, identity.uid, { challengeId });
    return out;
  });
  logger.info("mobile.identity.code_sent", { email: maskEmail(identity.email), provider: identity.provider });
  return { body: { challengeId, emailMasked: maskEmail(identity.email), ...timing, ...sent }, proof: null };
}

/** A new code for the same sign-in: 30 seconds apart, 3 per sign-in; the old code stops working and the tries start again. */
export async function resendCode(challengeId: unknown) {
  const id = typeof challengeId === "string" && /^c_[0-9a-f]{32}$/.test(challengeId) ? challengeId : "";
  const unknown = () => new CodedError(400, "CHALLENGE_UNKNOWN", "That sign-in has expired. Please sign in again.");
  if (!id) throw unknown();
  return withKeyLocks([`gl-ch:${id}`], async () => {
    const row = await getRec("challenge", null, id);
    if (!row || Date.now() > Number(row.data.expiresAt) + 10 * 60_000) throw unknown();
    const d = row.data;
    if (Number(d.resends) >= MAX_RESENDS) throw new CodedError(429, "RESEND_LIMIT", "Too many codes requested. Please sign in again.");
    const wait = Math.ceil((Number(d.lastSentAt) + RESEND_GAP_S * 1000 - Date.now()) / 1000);
    if (wait > 0) throw new CodedError(429, "RESEND_TOO_SOON", "Please wait a few seconds before asking for another code.", { retryAfterSeconds: wait });
    await hit(`email:${sha(String(d.email))}`, EMAIL_CODES.max, EMAIL_CODES.windowMs);
    if (!emailMode() && !(await fixedCodeFor(String(d.uid), String(d.email)))) throw new CodedError(503, "EMAIL_NOT_CONFIGURED", "Sign-in by email isn't set up yet. Please try again later.");
    const sent = await issueCode(id, { uid: d.uid, email: d.email, name: d.name, provider: d.provider, resends: Number(d.resends) + 1 });
    return { emailMasked: maskEmail(String(d.email)), ...timing, ...sent };
  });
}

/** Step 2: the patient types the code. */
export async function verifyCode(challengeId: unknown, otp: unknown) {
  const code = String(otp ?? "").trim();
  if (!/^[0-9]{6}$/.test(code)) throw new CodedError(400, "INVALID_REQUEST", "Enter the 6-digit code sent to your email.");
  const id = typeof challengeId === "string" && /^c_[0-9a-f]{32}$/.test(challengeId) ? challengeId : "";
  if (!id) throw START_FAILED();
  const outcome = await withKeyLocks([`gl-ch:${id}`], async () => {
    const row = await getRec("challenge", null, id);
    if (!row || Date.now() > Number(row.data.expiresAt)) { if (row) await delRec(row.id); throw START_FAILED(); }
    const d = row.data;
    if (Number(d.attempts) >= MAX_TRIES) throw new CodedError(429, "OTP_LOCKED", "Too many wrong codes. Please sign in again.");
    let ok = same(String(d.hash), codeHash(String(d.salt), code));
    if (ok && d.fixed === true && (await fixedCodeFor(String(d.uid), String(d.email))) === null) ok = false; // the test account was switched off meanwhile
    if (!ok) { await putRec("challenge", null, id, { ...d, attempts: Number(d.attempts) + 1 }); throw START_FAILED(); }
    await delRec(row.id); // single use
    const ptr = await getRec("gl-uid", null, String(d.uid));
    if (ptr && ptr.data.challengeId === id) await delRec(ptr.id);
    return { identity: { uid: String(d.uid), email: String(d.email), name: String(d.name ?? ""), provider: String(d.provider) }, fixed: d.fixed === true };
  });
  return finish(outcome.identity, outcome.fixed);
}

// ── register / choose profile ──────────────────────────────────────────────────────────────────────────────────────────────────────

export interface IdentityProof { uid: string; email: string; cand: number[] }

/** The verified account from the proof (header `x-registration-proof` or the `m_reg` cookie), or null when it is not an email proof. */
export async function identityProof(req: Request): Promise<IdentityProof | null> {
  const token = req.headers.get("x-registration-proof") ?? readCookie(PROOF_COOKIE) ?? "";
  const p = await verifyPayload<{ uid?: string; email?: string; cand?: number[] }>(PROOF_PURPOSE, token);
  if (!p?.uid || !p.email) return null;
  return { uid: p.uid, email: p.email, cand: Array.isArray(p.cand) ? p.cand.filter((n) => Number.isInteger(n)) : [] };
}
export const proofRequired = () => new CodedError(403, "PROOF_REQUIRED", "Please verify your email first.");

export async function registerWithProof(proof: IdentityProof, input: Record<string, unknown>, provider = "google.com") {
  const rawPhone = input.phone == null ? "" : String(input.phone).trim();
  if (rawPhone && (rawPhone.replace(/\D/g, "").length < 7 || rawPhone.length > 20)) throw new CodedError(400, "INVALID_REQUEST", "Please enter a valid phone number.");
  return withKeyLocks([`gl-link:${proof.uid}`], async () => {
    const have = await getRec("identity", null, proof.uid);
    if (proof.cand.length > 0 || ((have?.data.patientIds as number[] | undefined) ?? []).length > 0 || (await patientsFor(proof.uid, proof.email)).length > 0)
      throw new CodedError(409, "ALREADY_REGISTERED", "This account already has a profile. Please sign in again.");
    const patient = await createAppPatient({ phone: rawPhone, email: proof.email, known: async () => [] }, { ...input, email: proof.email })
      .catch((err) => { throw err instanceof ValidationError ? new CodedError(400, "INVALID_REQUEST", firstProblem(err)) : err; });
    const identity = { uid: proof.uid, email: proof.email, name: "", provider };
    const now = new Date().toISOString();
    await putRec("identity", null, proof.uid, { provider, email: proof.email, patientIds: [patient.id], createdAt: now, lastLoginAt: now });
    await auditLogin(patient, identity);
    return { patient: await patientView(patient), token: await issueLoginToken(patient, patient.phone ?? "", { googleUid: proof.uid }) };
  });
}

export async function chooseWithProof(proof: IdentityProof, patientId: number) {
  if (!proof.cand.includes(patientId)) throw new CodedError(404, "NOT_FOUND", "We couldn't find that.");
  const patient = (await patientsRepo.getRow(patientId)) as PatientRow | null;
  if (!patient) throw new CodedError(404, "NOT_FOUND", "We couldn't find that.");
  await auditLogin(patient, { email: proof.email, provider: "google.com" });
  return { patient: await patientView(patient), token: await issueLoginToken(patient, patient.phone ?? "", { googleUid: proof.uid }) };
}
