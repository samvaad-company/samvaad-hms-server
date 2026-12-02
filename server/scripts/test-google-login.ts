/**
 * Tests for the patient app's Google / Apple sign-in with an emailed code (/m/api/auth/google, /apple, /google/resend, /google/verify,
 * /register, /choose-profile). Firebase and the email sender are replaced by stand-ins; every rule in the spec is checked here.
 *
 *   npm run test:google-login
 */
import assert from "node:assert/strict";

Object.assign(process.env, {
  DATABASE_DRIVER: process.env.DATABASE_DRIVER || "memory",
  SESSION_SECRET: "test-session-secret-0123456789abcdef",
  LOG_LEVEL: process.env.TEST_LOG_LEVEL || "error",
});
for (const k of ["MOBILE_APP_KEY", "MOBILE_LOGIN_METHODS", "MOBILE_EMAIL_MODE", "EMAIL_OTP_REQUIRED", "MOBILE_TEST_EMAILS", "MOBILE_ALLOWED_PROVIDERS", "NODE_ENV", "UNOSEND_API_KEY", "MOBILE_EMAIL_FROM"]) delete process.env[k];

const { createApp } = await import("@/app");
const { patientsRepo, auditRepo } = await import("@/repositories");
const { setIdTokenVerifier } = await import("@/mobile/identity-verifier");
const { setEmailSender } = await import("@/mobile/email-sender");
const { getRec, putRec } = await import("@/mobile/store");
const { resetConfigCache } = await import("@/config/env");
const { app } = await createApp();

// ── stand-ins ──
const sent: { to: string; code: string; text: string }[] = [];
setEmailSender(async (to, _subject, text) => { sent.push({ to, text, code: /code is (\d{6})/.exec(text)?.[1] ?? "" }); });
const codeFor = (email: string) => [...sent].reverse().find((m) => m.to === email)?.code ?? "";
type Claims = { uid: string; email?: string; emailVerified?: boolean; name?: string; provider?: string; authTime?: number };
setIdTokenVerifier(async (t) => {
  if (!t.startsWith("tok:")) throw new Error("bad token");
  return JSON.parse(Buffer.from(t.slice(4), "base64url").toString()) as Claims;
});
const tok = (c: Partial<Claims> & { uid: string }) => `tok:${Buffer.from(JSON.stringify({ email: `${c.uid}@gmail.com`, emailVerified: true, name: "Test User", provider: "google.com", authTime: Math.floor(Date.now() / 1000), ...c })).toString("base64url")}`;

let ipCounter = 0;
async function call(path: string, body?: unknown, opts: { headers?: Record<string, string>; method?: string; ip?: string } = {}) {
  const headers: Record<string, string> = { "x-forwarded-for": opts.ip ?? `10.1.0.${++ipCounter}`, ...(opts.headers ?? {}) };
  if (body !== undefined) headers["content-type"] = "application/json";
  const res = await app.fetch(new Request(`http://localhost/m/api${path}`, { method: opts.method ?? "POST", headers, body: body === undefined ? undefined : JSON.stringify(body) }));
  const text = await res.clone().text();
  let json: any = null; try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json, text, res };
}
const start = (uid: string, over: Partial<Claims> = {}, path = "/auth/google", ip?: string) => call(path, { idToken: tok({ uid, ...over }) }, { ip });
const verify = (challengeId: string, otp: string, path = "/auth/google/verify") => call(path, { challengeId, otp });
const emailOf = (uid: string) => `${uid}@gmail.com`;
/** Start + verify with the emailed code. */
async function signIn(uid: string, over: Partial<Claims> = {}) {
  const s = await start(uid, over); assert.equal(s.status, 200, s.text);
  return verify(s.json.challengeId, codeFor((over.email ?? emailOf(uid)).toLowerCase()));
}
let n = 0;
const makePatient = async (email: string | null, name = "Patient X", extra: Record<string, unknown> = {}) =>
  (await patientsRepo.create({ hospital_id: 1, patient_code: `HMS-G${++n}${Date.now() % 1000}`, name, age: 30, gender: "Female", phone: `90010${String(++n).padStart(5, "0")}`, email, status: "Active", reason: "x", doctor: "", visit_date: "x", visit_time: "x", ...extra } as never)) as { id: number };

const tests: { name: string; fn: () => Promise<void> }[] = [];
const test = (name: string, fn: () => Promise<void>) => tests.push({ name, fn });

test("start: a valid Google token sends a 6-digit code to the TOKEN's email, answers the documented shape, and stores only a salted hash", async () => {
  const r = await call("/auth/google", { idToken: tok({ uid: "u1", email: "Sunita.One@Gmail.com" }), email: "attacker@evil.com" });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.ok, true);
  assert.match(r.json.challengeId, /^c_[0-9a-f]{32}$/);
  assert.equal(r.json.emailMasked, "s***@gmail.com");
  assert.equal(r.json.expiresInSeconds, 300);
  assert.equal(r.json.resendAfterSeconds, 30);
  assert.equal(r.json.devOtp, undefined, "never returned when an email provider is configured");
  const mail = sent.at(-1)!;
  assert.equal(mail.to, "sunita.one@gmail.com", "email comes from the token (lower-cased), never from the request");
  assert.match(mail.code, /^\d{6}$/);
  const row = await getRec("challenge", null, r.json.challengeId);
  assert.ok(row && !JSON.stringify(row).includes(mail.code), "the code is not stored in clear");
  assert.ok(row!.data.salt && row!.data.hash);
  assert.ok(!r.text.includes(mail.code));
  assert.equal(r.res.headers.get("cache-control"), "private, no-store");
});

test("start: bad tokens are refused with the documented status and code", async () => {
  const now = Math.floor(Date.now() / 1000);
  const cases: [string, any, number, string][] = [
    ["garbage", { idToken: "x" }, 400, "INVALID_REQUEST"],
    ["no token", {}, 400, "INVALID_REQUEST"],
    ["not a token the verifier knows", { idToken: "nonsense-token-nonsense-token" }, 400, "TOKEN_INVALID"],
    ["wrong provider (password)", { idToken: tok({ uid: "bp", provider: "password" }) }, 400, "TOKEN_INVALID"],
    ["an Apple token on the Google endpoint", { idToken: tok({ uid: "bp2", provider: "apple.com" }) }, 400, "TOKEN_INVALID"],
    ["signed in more than 5 minutes ago", { idToken: tok({ uid: "bp3", authTime: now - 301 }) }, 400, "TOKEN_INVALID"],
    ["signed in 'in the future'", { idToken: tok({ uid: "bp4", authTime: now + 600 }) }, 400, "TOKEN_INVALID"],
    ["no auth_time", { idToken: tok({ uid: "bp5", authTime: undefined }) }, 400, "TOKEN_INVALID"],
    ["email not verified", { idToken: tok({ uid: "bp6", emailVerified: false }) }, 403, "EMAIL_NOT_VERIFIED"],
    ["no email", { idToken: tok({ uid: "bp7", email: "" }) }, 403, "EMAIL_NOT_VERIFIED"],
    ["email that is not an email", { idToken: tok({ uid: "bp8", email: "not-an-email" }) }, 400, "TOKEN_INVALID"],
  ];
  const before = sent.length;
  for (const [label, body, status, code] of cases) {
    const r = await call("/auth/google", body);
    assert.equal(r.status, status, `${label}: ${r.text}`);
    assert.equal(r.json.ok, false);
    assert.equal(r.json.code, code, label);
    assert.equal(typeof r.json.error, "string");
    assert.notEqual(r.status, 401, "open /auth calls never use 401");
  }
  assert.equal(sent.length, before, "no email for any of them");
});

test("start: the same reply whether or not a patient exists for the email (no way to find out who is registered)", async () => {
  await makePatient("known.person@gmail.com");
  const a = await start("enum1", { email: "known.person@gmail.com" });
  const b = await start("enum2", { email: "nobody.here@gmail.com" });
  assert.equal(a.status, 200); assert.equal(b.status, 200);
  assert.deepEqual(Object.keys(a.json).sort(), Object.keys(b.json).sort());
});

test("verify: nobody on file → register with the email proof; the proof is bound to the account; the client's email and a reuse are refused", async () => {
  const s = await start("newbie", { name: "Sunita Sharma" });
  const code = codeFor(emailOf("newbie"));
  const wrong = await verify(s.json.challengeId, code === "000000" ? "111111" : "000000");
  assert.equal(wrong.status, 400); assert.equal(wrong.json.code, "OTP_INVALID");
  assert.equal(wrong.json.error, "That code is incorrect or has expired. Please try again.");
  const v = await verify(s.json.challengeId, code);
  assert.equal(v.status, 200, v.text);
  assert.equal(v.json.patientFound, false);
  assert.equal(v.json.email, "newbie@gmail.com");
  assert.equal(v.json.name, "Sunita Sharma");
  assert.ok(v.json.registrationProof);
  assert.equal(v.res.headers.get("x-registration-proof"), v.json.registrationProof);
  assert.match(v.res.headers.get("set-cookie") ?? "", /m_reg=.*HttpOnly/i);
  assert.equal((await verify(s.json.challengeId, code)).status, 400, "a code works once");

  const proof = v.json.registrationProof;
  const noProof = await call("/auth/register", { name: "Sunita Sharma", age: 34, gender: "Female", hospitalId: 1 });
  assert.equal(noProof.status, 403); assert.equal(noProof.json.code, "PROOF_REQUIRED");
  const bad = await call("/auth/register", { name: "S", age: 34, gender: "Female", hospitalId: 1 }, { headers: { "x-registration-proof": proof } });
  assert.equal(bad.status, 400);
  assert.equal((await call("/auth/register", { name: "Sunita Sharma", age: 34, gender: "Female", hospitalId: 1, phone: "12" }, { headers: { "x-registration-proof": proof } })).status, 400);
  const reg = await call("/auth/register", { name: "Sunita Sharma", age: 34, gender: "Female", hospitalId: 1, email: "attacker@evil.com", phone: "9876543210", bloodGroup: "O+" }, { headers: { "x-registration-proof": proof } });
  assert.equal(reg.status, 201, reg.text);
  assert.equal(reg.json.patient.email, "newbie@gmail.com", "the verified email wins over anything the app sends");
  assert.ok(reg.json.token);
  const me = await call("/patients/me", undefined, { method: "GET", headers: { authorization: `Bearer ${reg.json.token}` } });
  assert.equal(me.status, 200, me.text);
  assert.equal(me.json.patient.email, "newbie@gmail.com");
  const again = await call("/auth/register", { name: "Sunita Sharma", age: 34, gender: "Female", hospitalId: 1 }, { headers: { "x-registration-proof": proof } });
  assert.equal(again.status, 409); assert.equal(again.json.code, "ALREADY_REGISTERED");
  // the next sign-in finds the profile through the stored link
  const next = await signIn("newbie");
  assert.equal(next.json.patientFound, true); assert.equal(next.json.multipleProfiles, false); assert.ok(next.json.token);
  // register without a phone is allowed
  const v2 = await signIn("nophone");
  const reg2 = await call("/auth/register", { name: "No Phone", age: 20, gender: "Male", hospitalId: 1 }, { headers: { "x-registration-proof": v2.json.registrationProof } });
  assert.equal(reg2.status, 201, reg2.text);
});

test("verify: an existing patient with that email (any letter case) signs in and is linked; later sign-ins use the link even if the email changes", async () => {
  const p = await makePatient("Mixed.Case@Gmail.com", "Linked Patient");
  const v = await signIn("linked", { email: "mixed.case@gmail.com" });
  assert.equal(v.status, 200, v.text);
  assert.equal(v.json.patientFound, true); assert.equal(v.json.multipleProfiles, false);
  assert.equal(v.json.patient.id, String(p.id));
  assert.ok(v.json.token && !v.json.registrationProof);
  const link = await getRec("identity", null, "linked");
  assert.deepEqual(link?.data.patientIds, [p.id]);
  await patientsRepo.update(p.id, { email: "changed@elsewhere.com" } as never);
  const v2 = await signIn("linked", { email: "mixed.case@gmail.com" });
  assert.equal(v2.json.patient.id, String(p.id), "found through the link, not the email");
  // a different Google account with the same email is NOT silently given the patient once the first is linked? (it matches by email only if the email still matches)
  const other = await signIn("someone-else", { email: "changed@elsewhere.com" });
  assert.equal(other.json.patientFound, true, "an account whose verified email is the patient's current email may match");
});

test("verify: several profiles → choose one; only a candidate of THIS proof can be chosen", async () => {
  const a = await makePatient("family@gmail.com", "Parent"), b = await makePatient("family@gmail.com", "Child");
  const stranger = await makePatient("stranger@gmail.com", "Stranger");
  const v = await signIn("family");
  assert.equal(v.json.multipleProfiles, true);
  assert.deepEqual(v.json.patients.map((p: any) => p.id).sort(), [String(a.id), String(b.id)].sort());
  assert.ok(!v.json.token && v.json.registrationProof);
  const proof = v.json.registrationProof;
  const h = { "x-registration-proof": proof };
  assert.equal((await call("/auth/choose-profile", { patientId: String(stranger.id) }, { headers: h })).status, 404, "not one of this account's profiles");
  assert.equal((await call("/auth/choose-profile", { patientId: "abc" }, { headers: h })).status, 404);
  const noProof = await call("/auth/choose-profile", { patientId: String(a.id) });
  assert.equal(noProof.status, 403); assert.equal(noProof.json.code, "PROOF_REQUIRED");
  const ok = await call("/auth/choose-profile", { patientId: String(b.id) }, { headers: h });
  assert.equal(ok.status, 200, ok.text);
  assert.equal(ok.json.patient.id, String(b.id)); assert.ok(ok.json.token);
  // the proof of a different account cannot choose these profiles
  const other = await signIn("family-other", { email: "family-other@gmail.com" });
  assert.equal((await call("/auth/choose-profile", { patientId: String(a.id) }, { headers: { "x-registration-proof": other.json.registrationProof } })).status, 404);
  // a login token or a phone-style proof is not a proof
  const tokenAsProof = await call("/auth/choose-profile", { patientId: String(a.id) }, { headers: { "x-registration-proof": ok.json.token } });
  assert.equal(tokenAsProof.status, 403);
  // a proof does not work as a login token
  const asLogin = await call("/patients/me", undefined, { method: "GET", headers: { authorization: `Bearer ${proof}` } });
  assert.equal(asLogin.status, 401);
});

test("verify: 5 wrong tries lock the sign-in even for the right code; expired, unknown and malformed are refused; parallel guesses cannot beat the limit", async () => {
  const s = await start("locker");
  const code = codeFor(emailOf("locker"));
  const wrong = code === "000000" ? "111111" : "000000";
  for (let i = 0; i < 5; i++) { const r = await verify(s.json.challengeId, wrong); assert.equal(r.status, 400); assert.equal(r.json.code, "OTP_INVALID"); }
  const locked = await verify(s.json.challengeId, code);
  assert.equal(locked.status, 429); assert.equal(locked.json.code, "OTP_LOCKED");

  const p = await start("parallel");
  const pc = codeFor(emailOf("parallel"));
  const pw = pc === "000000" ? "111111" : "000000";
  const results = await Promise.all(Array.from({ length: 12 }, () => verify(p.json.challengeId, pw)));
  assert.equal(results.filter((r) => r.status === 400).length, 5, "only 5 tries are ever allowed, even in parallel");
  assert.equal((await verify(p.json.challengeId, pc)).status, 429);

  const e = await start("expirer");
  const row = (await getRec("challenge", null, e.json.challengeId))!;
  await putRec("challenge", null, e.json.challengeId, { ...row.data, expiresAt: Date.now() - 1 });
  const ex = await verify(e.json.challengeId, codeFor(emailOf("expirer")));
  assert.equal(ex.status, 400); assert.equal(ex.json.code, "OTP_INVALID");

  assert.equal((await verify("c_" + "0".repeat(32), "123456")).json.code, "OTP_INVALID");
  assert.equal((await verify("nonsense", "123456")).json.code, "OTP_INVALID");
  const fmt = await verify(s.json.challengeId, "12345");
  assert.equal(fmt.status, 400); assert.equal(fmt.json.code, "INVALID_REQUEST");
  assert.equal((await verify(s.json.challengeId, "abcdef")).json.code, "INVALID_REQUEST");
});

test("start twice for one account: the earlier unused sign-in stops working", async () => {
  const first = await start("twice");
  const c1 = codeFor(emailOf("twice"));
  const second = await start("twice");
  assert.notEqual(first.json.challengeId, second.json.challengeId);
  assert.equal((await verify(first.json.challengeId, c1)).status, 400);
  assert.equal((await verify(second.json.challengeId, codeFor(emailOf("twice")))).status, 200);
});

test("resend: 30 s apart, 3 per sign-in, the old code stops working, the tries start again", async () => {
  const s = await start("resender");
  const id = s.json.challengeId;
  const c0 = codeFor(emailOf("resender"));
  const soon = await call("/auth/google/resend", { challengeId: id });
  assert.equal(soon.status, 429); assert.equal(soon.json.code, "RESEND_TOO_SOON");
  assert.ok(soon.json.retryAfterSeconds >= 1 && soon.json.retryAfterSeconds <= 30);
  const age = async () => { const r = (await getRec("challenge", null, id))!; await putRec("challenge", null, id, { ...r.data, lastSentAt: Date.now() - 31_000 }); };
  const wrong = c0 === "000000" ? "111111" : "000000";
  for (let i = 0; i < 5; i++) await verify(id, wrong);
  assert.equal((await verify(id, c0)).status, 429, "locked");
  await age();
  const r1 = await call("/auth/google/resend", { challengeId: id });
  assert.equal(r1.status, 200, r1.text);
  assert.deepEqual(Object.keys(r1.json).sort(), ["emailMasked", "expiresInSeconds", "ok", "resendAfterSeconds"]);
  const c1 = codeFor(emailOf("resender"));
  assert.notEqual(c1, c0);
  for (let i = 0; i < 2; i++) { await age(); assert.equal((await call("/auth/google/resend", { challengeId: id })).status, 200); }
  await age();
  const limit = await call("/auth/google/resend", { challengeId: id });
  assert.equal(limit.status, 429);
  assert.ok(["RESEND_LIMIT", "RATE_LIMITED"].includes(limit.json.code), limit.text);
  // the old codes are dead, the newest works
  assert.equal((await verify(id, c0)).status, 400);
  assert.equal((await verify(id, codeFor(emailOf("resender")))).status, 200);
  const gone = await call("/auth/google/resend", { challengeId: id });
  assert.equal(gone.status, 400); assert.equal(gone.json.code, "CHALLENGE_UNKNOWN");
  assert.equal((await call("/auth/google/resend", { challengeId: "nope" })).json.code, "CHALLENGE_UNKNOWN");
  assert.equal((await call("/auth/google/resend", {})).json.code, "CHALLENGE_UNKNOWN");
});

test("limits: 5 codes per email per 15 minutes, 20 starts per client per hour", async () => {
  for (let i = 0; i < 5; i++) assert.equal((await start("emaillimit")).status, 200);
  const r = await start("emaillimit");
  assert.equal(r.status, 429); assert.equal(r.json.code, "RATE_LIMITED");
  for (let i = 0; i < 20; i++) assert.equal((await start(`ipl${i}`, {}, "/auth/google", "203.0.113.9")).status, 200, `start ${i + 1}`);
  const blocked = await start("ipl-extra", {}, "/auth/google", "203.0.113.9");
  assert.equal(blocked.status, 429);
  assert.equal((await start("ipl-other", {}, "/auth/google", "203.0.113.10")).status, 200, "another client is not affected");
  // a forged first x-forwarded-for entry does not dodge the limit (the proxy's own, last entry counts)
  const forged = (n: number) => call("/auth/google", { idToken: tok({ uid: `forge${n}` }) }, { headers: { "x-forwarded-for": `1.1.1.${n}, 203.0.113.9` } });
  assert.equal((await forged(1)).status, 429);
});

test("apple: the same flow on /auth/apple with an apple.com token; the two providers are not interchangeable", async () => {
  const s = await call("/auth/apple", { idToken: tok({ uid: "ap1", provider: "apple.com", email: "ap1@privaterelay.appleid.com" }) });
  assert.equal(s.status, 200, s.text);
  assert.equal(s.json.emailMasked, "a***@privaterelay.appleid.com");
  const v = await call("/auth/apple/verify", { challengeId: s.json.challengeId, otp: codeFor("ap1@privaterelay.appleid.com") });
  assert.equal(v.status, 200, v.text);
  assert.equal(v.json.patientFound, false);
  assert.equal((await call("/auth/apple", { idToken: tok({ uid: "ap2", provider: "google.com" }) })).json.code, "TOKEN_INVALID");
  const s2 = await call("/auth/apple", { idToken: tok({ uid: "ap3", provider: "apple.com" }) });
  const r = await call("/auth/apple/resend", { challengeId: s2.json.challengeId });
  assert.equal(r.status, 429);
  process.env.MOBILE_ALLOWED_PROVIDERS = "google.com";
  try { assert.equal((await call("/auth/apple", { idToken: tok({ uid: "ap4", provider: "apple.com" }) })).json.code, "TOKEN_INVALID", "a provider that is switched off is refused"); }
  finally { delete process.env.MOBILE_ALLOWED_PROVIDERS; }
});

test("the logged-in API works with the new login token, and a Google sign-in leaves an audit entry with a masked email and no code", async () => {
  const p = await makePatient("audited@gmail.com", "Audited");
  const v = await signIn("audited");
  const me = await call("/appointments", undefined, { method: "GET", headers: { authorization: `Bearer ${v.json.token}` } });
  assert.equal(me.status, 200, me.text);
  const rows = ((await auditRepo.listRows({ unpaged: true } as never)).rows as any[]).filter((r) => r.meta?.via === "mobile-google" && String(r.entity_id) === String(p.id));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].meta.email, "a***@gmail.com");
  assert.ok(!JSON.stringify(rows[0]).includes("audited@gmail.com"));
});

test("phone sign-in is off by default (404) and comes back with MOBILE_LOGIN_METHODS", async () => {
  assert.equal((await call("/auth/request-otp", { phone: "9876543210" })).status, 404);
  assert.equal((await call("/auth/verify-otp", { phone: "9876543210", otp: "123456" })).status, 404);
  process.env.MOBILE_LOGIN_METHODS = "google,phone";
  try { assert.equal((await call("/auth/request-otp", { phone: "9876543210" })).status, 200); }
  finally { delete process.env.MOBILE_LOGIN_METHODS; }
});

test("email setup: not configured → 503 EMAIL_NOT_CONFIGURED; dev mode returns devOtp outside production only; sending failures are a clean 502", async () => {
  setEmailSender(null);
  try {
    const none = await start("cfg1");
    assert.equal(none.status, 503); assert.equal(none.json.code, "EMAIL_NOT_CONFIGURED");
    process.env.MOBILE_EMAIL_MODE = "dev";
    const dev = await start("cfg2");
    assert.equal(dev.status, 200); assert.match(dev.json.devOtp, /^\d{6}$/);
    assert.equal((await verify(dev.json.challengeId, dev.json.devOtp)).status, 200);
    process.env.NODE_ENV = "production"; resetConfigCache();
    const prod = await start("cfg3");
    assert.equal(prod.status, 503, "production refuses dev mode"); assert.equal(prod.json.devOtp, undefined);
    delete process.env.NODE_ENV; resetConfigCache();
    setEmailSender(async () => { throw new Error("smtp down"); });
    delete process.env.MOBILE_EMAIL_MODE;
    const fail = await start("cfg4");
    assert.equal(fail.status, 502); assert.equal(fail.json.code, "EMAIL_SEND_FAILED");
  } finally {
    delete process.env.MOBILE_EMAIL_MODE; delete process.env.NODE_ENV; resetConfigCache();
    setEmailSender(async (to, _s, text) => { sent.push({ to, text, code: /code is (\d{6})/.exec(text)?.[1] ?? "" }); });
  }
});

test("EMAIL_OTP_REQUIRED=false: the verified account alone signs in, with the same three results and no email", async () => {
  process.env.EMAIL_OTP_REQUIRED = "false";
  try {
    const before = sent.length;
    const none = await start("noteotp");
    assert.equal(none.status, 200); assert.equal(none.json.patientFound, false); assert.ok(none.json.registrationProof);
    await makePatient("noteotp2@gmail.com", "Direct");
    const one = await start("noteotp2");
    assert.equal(one.json.patientFound, true); assert.ok(one.json.token);
    assert.equal(sent.length, before);
  } finally { delete process.env.EMAIL_OTP_REQUIRED; }
});

test("test accounts: a listed email whose patient is marked is_test signs in with the fixed code and no email; every other case is the normal flow", async () => {
  const fixed = "482915", wrongFixed = "000111";
  await makePatient("reviewer@gmail.com", "Review Person", { is_test: true });
  await makePatient("notmarked@gmail.com", "Real Person");
  process.env.MOBILE_TEST_EMAILS = `reviewer@gmail.com:${fixed}, notmarked@gmail.com:${fixed},bad-entry,x@y.com:12345,nopatient@gmail.com:${fixed}`;
  try {
    const before = sent.length;
    const s = await start("reviewer", { email: "Reviewer@Gmail.com" });
    assert.equal(s.status, 200, s.text);
    assert.equal(sent.length, before, "no email is sent for a test account");
    assert.equal(s.json.devOtp, undefined);
    assert.ok(!s.text.includes(fixed));
    for (let i = 0; i < 5; i++) assert.equal((await verify(s.json.challengeId, wrongFixed)).status, 400);
    assert.equal((await verify(s.json.challengeId, fixed)).status, 429, "the 5-tries lock applies to the fixed code too");
    const s2 = await start("reviewer", { email: "Reviewer@Gmail.com" });
    const ok = await verify(s2.json.challengeId, fixed);
    assert.equal(ok.status, 200, ok.text); assert.ok(ok.json.token);
    const rows = ((await auditRepo.listRows({ unpaged: true } as never)).rows as any[]).filter((r) => r.meta?.via === "mobile-test-login");
    assert.ok(rows.length >= 1 && !JSON.stringify(rows).includes(fixed));
    // not marked → normal email flow, the fixed code is useless
    const s3 = await start("notmarked");
    assert.equal(sent.at(-1)!.to, "notmarked@gmail.com");
    assert.equal((await verify(s3.json.challengeId, fixed)).status, 400);
    // listed but no patient at all → normal flow
    const s4 = await start("nopatient"); assert.equal(sent.at(-1)!.to, "nopatient@gmail.com");
    assert.equal((await verify(s4.json.challengeId, fixed)).status, 400);
    // a code for one test email does not open another
    await makePatient("reviewer2@gmail.com", "Review Two", { is_test: true });
    process.env.MOBILE_TEST_EMAILS = `reviewer@gmail.com:${fixed},reviewer2@gmail.com:135790`;
    const s5 = await start("reviewer2");
    assert.equal((await verify(s5.json.challengeId, fixed)).status, 400);
    // production: more than 5 entries switches it off
    process.env.MOBILE_TEST_EMAILS = Array.from({ length: 6 }, (_, i) => `t${i}@gmail.com:${fixed}`).join(",") + `,reviewer@gmail.com:${fixed}`;
    process.env.NODE_ENV = "production"; resetConfigCache(); 
    const s6 = await start("reviewer", { email: "reviewer@gmail.com" });
    assert.equal(sent.at(-1)!.to, "reviewer@gmail.com", "back to a normal email");
    assert.equal((await verify(s6.json.challengeId, fixed)).status, 400);
  } finally { delete process.env.MOBILE_TEST_EMAILS; delete process.env.NODE_ENV; delete process.env.MOBILE_EMAIL_MODE; resetConfigCache(); }
});

test("no secrets in responses: no code, no token and no other person's data in any failure", async () => {
  const s = await start("clean");
  const code = codeFor(emailOf("clean"));
  const r = await verify(s.json.challengeId, code === "000000" ? "111111" : "000000");
  assert.ok(!r.text.includes(code) && !r.text.includes(emailOf("clean")) && !r.text.includes("hash") && !r.text.includes("salt"));
});

test("unosend: the request goes to Unosend only, with tracking off and the code not in the subject; failures are a clean 502 that leaks nothing", async () => {
  const realFetch = globalThis.fetch;
  const calls: { url: string; init: RequestInit }[] = [];
  let answer = () => new Response(JSON.stringify({ success: true, data: { id: "e1", status: "queued" } }), { status: 200 });
  globalThis.fetch = (async (url: unknown, init: RequestInit) => { calls.push({ url: String(url), init }); return answer(); }) as typeof fetch;
  setEmailSender(null);
  process.env.UNOSEND_API_KEY = "un_test_key_not_real";
  try {
    const r = await start("uno1");
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.devOtp, undefined);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://api.unosend.co/emails");
    assert.equal(calls[0].init.redirect, "error");
    assert.equal((calls[0].init.headers as Record<string, string>).authorization, "Bearer un_test_key_not_real");
    const body = JSON.parse(String(calls[0].init.body));
    assert.deepEqual(body.to, ["uno1@gmail.com"]);
    assert.equal(body.from, "Samvaad Care <no-reply@samvaadai.com>");
    assert.deepEqual(body.tracking, { open: false, click: false });
    const code = /code is ([0-9]{6})/.exec(body.text)![1];
    assert.ok(!body.subject.includes(code));
    assert.equal((await verify(r.json.challengeId, code)).status, 200);
    for (const [i, bad] of [() => new Response(JSON.stringify({ success: false }), { status: 200 }), () => new Response("secret provider detail", { status: 401 }), () => { throw new Error("network"); }].entries()) {
      answer = bad as typeof answer;
      const f = await start(`unofail${i}`);
      assert.equal(f.status, 502, f.text);
      assert.equal(f.json.code, "EMAIL_SEND_FAILED");
      assert.ok(!f.text.includes("secret") && !f.text.includes("un_test"));
    }
    process.env.MOBILE_EMAIL_MODE = "smtp";
    assert.equal((await start("uno2")).status, 503, "an unknown mode is not guessed");
  } finally {
    globalThis.fetch = realFetch; delete process.env.UNOSEND_API_KEY; delete process.env.MOBILE_EMAIL_MODE;
    setEmailSender(async (to, _s, text) => { sent.push({ to, text, code: /code is ([0-9]{6})/.exec(text)?.[1] ?? "" }); });
  }
});

let passed = 0;
for (const t of tests) {
  try { await t.fn(); passed++; console.log(`  PASS  ${t.name}`); }
  catch (e) { console.log(`  FAIL  ${t.name}\n        ${(e as Error).stack?.split("\n").slice(0, 8).join("\n        ")}`); }
}
console.log(`\n${passed}/${tests.length} passed`);
process.exit(passed === tests.length ? 0 : 1);
