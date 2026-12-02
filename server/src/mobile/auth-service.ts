/**
 * Patient mobile app: sign in with a phone number and a one-time code, register a new patient, choose between several profiles on one phone.
 *
 * - A code is 6 digits, valid 5 minutes, 5 wrong tries, and a phone may ask for at most 5 codes per 15 minutes. Only a hash of the code is kept.
 * - How the code reaches the phone is the hospital's choice, because the HMS has no SMS provider of its own:
 *     MOBILE_OTP_MODE=webhook + MOBILE_OTP_WEBHOOK_URL   the HMS POSTs { phone, otp, expiresInMinutes } there (signed with MOBILE_OTP_WEBHOOK_SECRET
 *                                                        when set, header x-hms-signature: sha256=<hmac of the body>), so an SMS or WhatsApp
 *                                                        sender (MSG91, Twilio, a WhatsApp template) can be plugged in without changing the HMS.
 *     MOBILE_OTP_MODE=dev                                the code is returned as `devOtp`. The default outside production; never use it in production.
 *   In production with neither, asking for a code answers 503 rather than pretending to send one.
 * - After the code is proven the app is given a short "this phone is verified" proof (15 minutes), needed to register or choose a profile.
 *   It is returned as `registrationProof` and also set as a cookie; either may be sent back (header `x-registration-proof`, or the cookie).
 */
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { hospitalsRepo, patientsRepo } from "@/repositories";
import { type HospitalRow, type PatientRow } from "@/db/tables";
import { AppError, BadRequestError, ConflictError, NotFoundError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { signPayload, verifyPayload, type Session } from "@/auth/session";
import { getConfig } from "@/config/env";
import { validate } from "@/lib/validation";
import { nextNumber } from "@/services/id-service";
import { displayDate, displayTime } from "@/services/helpers";
import { audit } from "@/services/audit";
import { readCookie } from "@/http/request-context";
import { delRec, getRec, listRecs, putRec } from "@/mobile/store";
import { issueLoginToken, patientView } from "@/mobile/gateway";

const OTP_MINUTES = 5;
const MAX_TRIES = 5;
const MAX_CODES = 5;
const WINDOW_MS = 15 * 60_000;
const PROOF_PURPOSE = "mobile-reg";
export const PROOF_COOKIE = "m_reg";

const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "");
/** The last 10 digits, so +91 98765 43210, 09876543210 and 9876543210 are the same phone. */
export const phoneKey = (v: unknown) => digits(v).slice(-10);

const hashOf = (phone: string, otp: string) => createHmac("sha256", getConfig().sessionSecret).update(`mobile-otp:${phone}:${otp}`).digest("hex");
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Every patient record (in any hospital) that has this phone number. */
export async function patientsByPhone(phone: string): Promise<PatientRow[]> {
  const key = phoneKey(phone);
  if (key.length < 7) return [];
  const { rows } = await patientsRepo.listRows({ unpaged: true, filters: [{ column: "phone", op: "like", value: key }] } as never);
  return (rows as PatientRow[]).filter((p) => phoneKey(p.phone) === key).sort((a, b) => a.id - b.id);
}

/** Test sign-in: MOBILE_TEST_LOGIN=true, MOBILE_TEST_PHONE=<the one test phone>, MOBILE_TEST_OTP=<6 digits>. That phone (only) signs in with that code; nothing is sent. */
const testCode = () => { const c = (process.env.MOBILE_TEST_OTP ?? "").trim(); return /^[0-9]{6}$/.test(c) ? c : null; };
const isTestPhone = (key: string) => (process.env.MOBILE_TEST_LOGIN ?? "").trim().toLowerCase() === "true" && testCode() !== null && phoneKey(process.env.MOBILE_TEST_PHONE) === key && key.length === 10;

async function deliver(phone: string, otp: string): Promise<{ devOtp?: string }> {
  const prod = getConfig().isProduction;
  const mode = (process.env.MOBILE_OTP_MODE ?? "").toLowerCase() || (prod ? "" : "dev");
  if (mode === "webhook" && process.env.MOBILE_OTP_WEBHOOK_URL) {
    const body = JSON.stringify({ phone, otp, expiresInMinutes: OTP_MINUTES });
    const secret = process.env.MOBILE_OTP_WEBHOOK_SECRET;
    const res = await fetch(process.env.MOBILE_OTP_WEBHOOK_URL, {
      method: "POST", body, signal: AbortSignal.timeout(8000),
      headers: { "content-type": "application/json", ...(secret ? { "x-hms-signature": `sha256=${createHmac("sha256", secret).update(body).digest("hex")}` } : {}) },
    }).catch(() => null);
    if (!res || !res.ok) {
      logger.error("mobile.otp.delivery_failed", { status: res?.status ?? 0 });
      throw new AppError(502, "INTERNAL", "We couldn't send the code just now. Please try again in a moment.");
    }
    return {};
  }
  if (mode === "dev") return { devOtp: otp };
  throw new AppError(503, "INTERNAL", "Login by phone isn't set up yet. Please try again later.");
}

/** MOBILE_LOGIN_METHODS: "google" (default), "phone", or "google,phone". Phone sign-in answers 404 unless listed. */
export const loginMethods = (): string[] => (process.env.MOBILE_LOGIN_METHODS ?? "google").split(",").map((m) => m.trim().toLowerCase()).filter(Boolean);
export const phoneLoginEnabled = () => loginMethods().includes("phone");

export async function requestOtp(rawPhone: unknown) {
  if (!phoneLoginEnabled()) throw new NotFoundError("Endpoint");
  const phone = String(rawPhone ?? "").trim();
  if (phone.length < 7 || phone.length > 20 || digits(phone).length < 7) throw new BadRequestError("Please enter a valid phone number.");
  const key = phoneKey(phone);
  const have = await getRec("otp", null, key);
  const now = Date.now();
  const hits = (((have?.data.hits as number[] | undefined) ?? []).filter((t) => now - t < WINDOW_MS));
  if (hits.length >= MAX_CODES) throw new AppError(429, "RATE_LIMITED", "Too many requests. Please wait a few minutes and try again.");
  if (isTestPhone(key)) {
    logger.warn("mobile.test_login.requested", { phoneEnds: key.slice(-2) });
    await putRec("otp", null, key, { hash: hashOf(key, testCode() as string), expiresAt: now + OTP_MINUTES * 60_000, tries: 0, hits: [...hits, now] });
    return {};
  }
  const otp = String(randomInt(100000, 1000000));
  const sent = await deliver(phone, otp); // if it cannot be sent, nothing is stored and it is not counted
  await putRec("otp", null, key, { hash: hashOf(key, otp), expiresAt: now + OTP_MINUTES * 60_000, tries: 0, hits: [...hits, now] });
  return sent;
}

async function proofFor(phone: string): Promise<string> {
  return (await signPayload(PROOF_PURPOSE, { phone: phoneKey(phone) }, 15 * 60)).token;
}

export async function verifyOtp(rawPhone: unknown, rawOtp: unknown) {
  if (!phoneLoginEnabled()) throw new NotFoundError("Endpoint");
  const phone = String(rawPhone ?? "").trim();
  const otp = String(rawOtp ?? "").trim();
  const key = phoneKey(phone);
  const bad = new BadRequestError("That code is incorrect or has expired. Please try again.");
  if (!/^\d{6}$/.test(otp) || key.length < 7) throw bad;
  const row = await getRec("otp", null, key);
  if (!row || Date.now() > Number(row.data.expiresAt) || Number(row.data.tries) >= MAX_TRIES) throw bad;
  if (!same(String(row.data.hash), hashOf(key, otp))) {
    await putRec("otp", null, key, { ...row.data, tries: Number(row.data.tries) + 1 });
    throw bad;
  }
  await putRec("otp", null, key, { ...row.data, hash: "", expiresAt: 0 }); // one use; the request counter stays
  const patients = await patientsByPhone(phone);
  if (patients.length === 0) return { body: { patientFound: false }, proof: await proofFor(phone) };
  if (patients.length > 1) return { body: { patientFound: true, multipleProfiles: true, patients: await Promise.all(patients.map(patientView)) }, proof: await proofFor(phone) };
  const patient = patients[0];
  return { body: { patientFound: true, multipleProfiles: false, patient: await patientView(patient), token: await issueLoginToken(patient, key) }, proof: null };
}

/** The verified phone from the proof the app sends back, or a message to start again. */
export async function phoneFromProof(req: Request): Promise<string> {
  const token = req.headers.get("x-registration-proof") ?? readCookie(PROOF_COOKIE) ?? "";
  const p = await verifyPayload<{ phone?: string }>(PROOF_PURPOSE, token);
  if (!p?.phone) throw new AppError(403, "FORBIDDEN", "Please verify your phone number first.");
  return p.phone;
}

const registerSchema = {
  name: { type: "string", required: true, min: 2, max: 100 },
  age: { type: "number", required: true, min: 0, max: 150 },
  gender: { type: "enum", required: true, values: ["Male", "Female", "Other"] },
  email: { type: "string", required: false, max: 160, pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
  bloodGroup: { type: "enum", required: false, values: ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] },
  address: { type: "string", required: false, max: 240 },
  city: { type: "string", required: false, max: 80 },
  state: { type: "string", required: false, max: 80 },
  pincode: { type: "string", required: false, max: 12 },
} as const;

/** The app registers a patient at a hospital without a staff member: numbers and records are made as the front desk would. */
export function appActor(hospitalId: number): Session {
  return { userId: 0, name: "Patient app", email: "", role: "Patient App", hospitalId, radiologyCenterId: null, labCenterId: null, doctorId: null };
}

export async function registerPatient(phoneVerified: string, input: Record<string, unknown>) {
  const patient = await createAppPatient({ phone: phoneVerified, email: null, known: () => patientsByPhone(phoneVerified) }, input);
  return { patient: await patientView(patient), token: await issueLoginToken(patient, phoneVerified) };
}

/** Makes the patient as the front desk would. `contact.known` are the patients already on file for this phone or email (to refuse a double registration). */
export async function createAppPatient(contact: { phone: string; email: string | null; known: () => Promise<PatientRow[]> }, input: Record<string, unknown>): Promise<PatientRow> {
  const data = validate(registerSchema, input);
  const hospitalId = Number(input.hospitalId);
  if (!Number.isInteger(hospitalId) || hospitalId < 1) throw new BadRequestError("Please choose a hospital.");
  const hospital = (await hospitalsRepo.getRow(hospitalId)) as HospitalRow | null;
  if (!hospital || hospital.status === "Suspended" || hospital.status === "Inactive") throw new NotFoundError("Hospital");
  const existing = (await contact.known()).filter((p) => p.hospital_id === hospitalId && p.name.trim().toLowerCase() === data.name.trim().toLowerCase());
  if (existing.length) throw new ConflictError("You are already registered at this hospital with this name. Please log in again.");
  const actor = appActor(hospitalId);
  const code = await nextNumber("uhid", actor, async () => (await patientsRepo.listRows({ unpaged: true, filters: [{ column: "hospital_id", op: "eq", value: hospitalId }] } as never)).rows.map((r) => r.patient_code), { prefix: "HMS-", pad: 4 }, { gender: data.gender });
  const row = (await patientsRepo.create({
    hospital_id: hospitalId, patient_code: code, name: data.name.trim(), age: data.age, gender: data.gender, phone: contact.phone, email: contact.email ?? data.email ?? null,
    blood_group: data.bloodGroup ?? null, dob: null, reason: "Registered in the patient app", doctor_id: null, doctor: "", status: "Active",
    visit_date: displayDate(), visit_time: displayTime(), address: data.address ?? null, city: data.city ?? null, state: data.state ?? null, pincode: data.pincode ?? null,
    allergies: null, chronic_conditions: null, abha_id: null, emergency_name: null, emergency_relation: null, emergency_phone: null, insurer: null, policy_number: null, corporate: null,
  } as never)) as PatientRow;
  await audit(null, "create", "patient", row.id, { via: "patient-app" });
  return row;
}

export async function chooseProfile(phoneVerified: string, patientId: number) {
  const mine = (await patientsByPhone(phoneVerified)).find((p) => p.id === patientId);
  if (!mine) throw new NotFoundError("Profile");
  return { patient: await patientView(mine), token: await issueLoginToken(mine, phoneVerified) };
}

export async function clearCodes(phone: string): Promise<void> {
  for (const r of await listRecs("otp", null, phoneKey(phone))) await delRec(r.id);
}
export { proofFor };
