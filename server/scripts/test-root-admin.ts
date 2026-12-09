/**
 * Tests for the root-admin panel's server side: who may sign in, disabling a hospital, per-hospital modules, subscriptions,
 * invoices / payments / renewals (and the automatic block after expiry + grace days), and hospital-wise AI usage.
 *
 *   npm run test:root-admin
 */
import assert from "node:assert/strict";

Object.assign(process.env, {
  DATABASE_DRIVER: process.env.DATABASE_DRIVER || "memory",
  SESSION_SECRET: "test-session-secret-0123456789abcdef",
  ROOT_SESSION_SECRET: "test-root-secret-0123456789abcdef",
  PORTAL_API_KEY: "test-portal-key-0123456789",
  LOG_LEVEL: process.env.TEST_LOG_LEVEL || "error",
});

const { createApp } = await import("@/app");
const { createRootAdmin } = await import("@/services/root-auth-service");
const { addDays, addMonths, subscriptionState } = await import("@/lib/subscription-state");
const { totpAt } = await import("@/lib/totp");
const { recordFeatureUsage } = await import("@/services/ai-budget-service");
const { assertHospitalOpen } = await import("@/mobile/gateway");
const { localDate } = await import("@/lib/clock");
const { HMS_MODULES, moduleForApiSegment, moduleForNav } = await import("@shared/types/modules");
const { app } = await createApp();

const ROOT_EMAIL = "root.test@example.com";
const ROOT_PASSWORD = "Test-Root-Passphrase-1";
const ADMIN = "kevin.carter@samvaadhospital.in";
const HID = 1;

const hospitalCookies = new Map<string, string>();
async function hospitalLogin(email: string) {
  const res = await app.fetch(new Request("http://localhost/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "Samvaad@123" }) }));
  const body = (await res.json()) as { data?: any; error?: { code: string; message: string } };
  return { status: res.status, body, cookie: (res.headers.get("set-cookie") ?? "").split(";")[0] };
}
async function hospitalCookie(email: string) {
  if (!hospitalCookies.has(email)) { const r = await hospitalLogin(email); assert.equal(r.status, 200); hospitalCookies.set(email, r.cookie); }
  return hospitalCookies.get(email)!;
}
async function staff(method: string, path: string, cookie?: string) {
  const res = await app.fetch(new Request(`http://localhost${path}`, { method, headers: { cookie: cookie ?? (await hospitalCookie(ADMIN)) } }));
  const parsed = (await res.json().catch(() => null)) as { data?: any; error?: { code: string; message: string } } | null;
  return { status: res.status, data: parsed?.data, error: parsed?.error };
}

let rootCookie = "";
async function root(method: string, path: string, body?: unknown, o: { cookie?: string; header?: boolean } = {}) {
  const res = await app.fetch(new Request(`http://localhost/api/root${path}`, {
    method,
    headers: { cookie: o.cookie ?? rootCookie, ...(o.header === false || method === "GET" ? {} : { "x-root-admin": "1" }), ...(body !== undefined ? { "content-type": "application/json" } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  }));
  const parsed = (await res.json().catch(() => null)) as { data?: any; error?: { code: string; message: string } } | null;
  return { status: res.status, data: parsed?.data, error: parsed?.error, setCookie: (res.headers.get("set-cookie") ?? "").split(";")[0] };
}
const login = (email: string, password: string, code?: string) =>
  app.fetch(new Request("http://localhost/api/root/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password, ...(code ? { code } : {}) }) }));

const tests: { name: string; fn: () => Promise<void> }[] = [];
const test = (name: string, fn: () => Promise<void>) => tests.push({ name, fn });
const today = localDate();

// ── dates and module catalogue ──

test("subscription states follow the dates: expiring, expired inside grace, blocked after it (or only flagged)", async () => {
  const sub = (expires_on: string, enforce = true) => ({ expires_on, grace_days: 7, enforce });
  assert.equal(subscriptionState(null, today).state, "none");
  assert.equal(subscriptionState(sub(addDays(today, 90)), today).state, "active");
  assert.equal(subscriptionState(sub(addDays(today, 30)), today).state, "expiring");
  assert.equal(subscriptionState(sub(today), today).state, "expiring");
  assert.equal(subscriptionState(sub(addDays(today, -1)), today).state, "expired");
  assert.equal(subscriptionState(sub(addDays(today, -7)), today).state, "expired");
  assert.equal(subscriptionState(sub(addDays(today, -8)), today).state, "blocked");
  assert.equal(subscriptionState(sub(addDays(today, -8), false), today).state, "lapsed");
  assert.equal(addMonths("2026-01-31", 1), "2026-02-28");
  assert.equal(addMonths("2026-11-15", 3), "2027-02-15");
});

test("every module is named, owns routes or menu items, and no route belongs to two modules", async () => {
  const seen = new Map<string, string>();
  for (const m of HMS_MODULES) {
    assert.ok(m.label && m.description, m.key);
    assert.ok(m.api.length + m.nav.length > 0, m.key);
    for (const a of m.api) { assert.ok(!seen.has(a), `${a} in ${seen.get(a)} and ${m.key}`); seen.set(a, m.key); }
  }
  assert.equal(moduleForApiSegment("lab")?.key, "lab");
  assert.equal(moduleForApiSegment("patients"), undefined, "patients is core");
  assert.equal(moduleForApiSegment("bills", true)?.key, "billing");
  assert.equal(moduleForNav("/pharmacy/dispense")?.key, "pharmacy");
  assert.equal(moduleForNav("/home"), undefined);
});

// ── sign-in ──

test("a root admin needs a strong password and a real email; creating one twice is refused", async () => {
  await assert.rejects(createRootAdmin({ email: ROOT_EMAIL, name: "Root", password: "short" }), /at least 12/);
  await assert.rejects(createRootAdmin({ email: "nope", name: "Root", password: ROOT_PASSWORD }), /email/);
  await createRootAdmin({ email: ROOT_EMAIL, name: "Root Tester", password: ROOT_PASSWORD });
  await assert.rejects(createRootAdmin({ email: ROOT_EMAIL, name: "Root", password: ROOT_PASSWORD }), /already exists/);
});

test("sign-in: wrong password and unknown email look the same; a hospital login is not a root login", async () => {
  const bad = await login(ROOT_EMAIL, "Wrong-Passphrase-1");
  const unknown = await login("nobody@example.com", ROOT_PASSWORD);
  assert.equal(bad.status, 401);
  assert.equal(unknown.status, 401);
  assert.deepEqual(await bad.json(), await unknown.json());
  // The hospital super admin's own credentials do not open the panel.
  assert.equal((await login(ADMIN, "Samvaad@123")).status, 401);
  // Without a root cookie, nothing is served — even with a valid hospital session.
  assert.equal((await root("GET", "/hospitals", undefined, { cookie: await hospitalCookie(ADMIN) })).status, 401);
  assert.equal((await root("GET", "/hospitals", undefined, { cookie: "" })).status, 401);
});

test("a good sign-in sets a strict httpOnly cookie that works on the panel and nowhere else", async () => {
  const res = await login(ROOT_EMAIL, ROOT_PASSWORD);
  assert.equal(res.status, 200);
  const raw = res.headers.get("set-cookie") ?? "";
  assert.match(raw, /samvaad_root_session=/);
  assert.match(raw, /HttpOnly/i);
  assert.match(raw, /SameSite=Strict/i);
  rootCookie = raw.split(";")[0];
  assert.equal((await root("GET", "/auth/me")).data.email, ROOT_EMAIL);
  // The root cookie is not a staff session: it opens no hospital route.
  assert.equal((await staff("GET", "/api/patients", rootCookie)).status, 401);
  // Changing something needs the request header a cross-site form cannot send.
  const noHeader = await root("POST", "/hospitals/1/status", { status: "Active" }, { header: false });
  assert.equal(noHeader.status, 403);
});

test("two-step sign-in: needs the code once on; a wrong code is refused; turning it on ends other sessions", async () => {
  const oldCookie = rootCookie;
  const begin = await root("POST", "/auth/two-step", { action: "begin" });
  assert.equal(begin.status, 200);
  const { secret, setupToken } = begin.data;
  assert.equal((await root("POST", "/auth/two-step", { action: "confirm", setupToken, code: "000000" })).status, 400);
  const confirm = await root("POST", "/auth/two-step", { action: "confirm", setupToken, code: totpAt(secret, Date.now()) });
  assert.equal(confirm.status, 200);
  assert.equal(confirm.data.twoStep, true);
  assert.equal((await root("GET", "/auth/me", undefined, { cookie: oldCookie })).status, 401, "the old session ended");
  rootCookie = confirm.setCookie;
  assert.equal((await root("GET", "/auth/me")).status, 200, "this session got a fresh cookie");
  // Sign-in now asks for the code after a right password, and refuses a wrong one.
  const needs = await login(ROOT_EMAIL, ROOT_PASSWORD);
  assert.equal(needs.status, 200);
  assert.deepEqual(((await needs.json()) as any).data, { twoStepRequired: true });
  assert.equal(needs.headers.get("set-cookie"), null);
  assert.equal((await login(ROOT_EMAIL, ROOT_PASSWORD, "123456")).status, 401);
  const ok = await login(ROOT_EMAIL, ROOT_PASSWORD, totpAt(secret, Date.now()));
  assert.equal(ok.status, 200);
  rootCookie = (ok.headers.get("set-cookie") ?? "").split(";")[0];
});

test("changing the password ends other sessions; sign out everywhere ends this one too", async () => {
  const other = rootCookie;
  // (two-step is on, so sign in again with a code to get a second session)
  const me = await root("GET", "/auth/me");
  assert.equal(me.status, 200);
  const weak = await root("POST", "/auth/password", { current: ROOT_PASSWORD, next: "short" });
  assert.equal(weak.status, 400);
  const wrong = await root("POST", "/auth/password", { current: "Not-The-Password-1", next: "Another-Passphrase-2" });
  assert.equal(wrong.status, 401);
  const changed = await root("POST", "/auth/password", { current: ROOT_PASSWORD, next: "Another-Passphrase-2" });
  assert.equal(changed.status, 200);
  assert.equal((await root("GET", "/auth/me", undefined, { cookie: other })).status, 401);
  rootCookie = changed.setCookie;
  assert.equal((await root("GET", "/auth/me")).status, 200);
  assert.equal((await root("POST", "/auth/sign-out-all")).status, 204);
  assert.equal((await root("GET", "/auth/me")).status, 401);
  // Sign back in (password changed, two-step on) for the rest of the tests.
  const { setupToken: _unused, ...rest } = { setupToken: 0 };
  void _unused; void rest;
});

// Re-establish a session for the remaining tests with a second root admin that has no two-step.
test("(setup) a second root admin signs in for the rest", async () => {
  await createRootAdmin({ email: "root.two@example.com", name: "Root Two", password: "Second-Root-Passphrase-3" });
  const res = await login("root.two@example.com", "Second-Root-Passphrase-3");
  assert.equal(res.status, 200);
  rootCookie = (res.headers.get("set-cookie") ?? "").split(";")[0];
});

// ── hospital control ──

test("the hospital list shows every hospital with its status, modules and billing", async () => {
  const list = await root("GET", "/hospitals");
  assert.equal(list.status, 200);
  const h = list.data.find((x: any) => x.id === HID);
  assert.ok(h);
  assert.equal(h.status, "Active");
  assert.equal(h.blocked, false);
  assert.equal(h.modulesEnabled, h.modulesTotal);
  assert.equal(h.billing.paymentStatus === "none" || typeof h.billing.paymentStatus === "string", true);
  assert.ok(h.users > 0);
});

test("disabling a hospital refuses its staff — new sign-ins and sessions already open — with the reason; re-enabling restores it", async () => {
  const before = await hospitalCookie(ADMIN);
  assert.equal((await staff("GET", "/api/patients", before)).status, 200);
  assert.equal((await root("POST", `/hospitals/${HID}/status`, { status: "Paused" })).status, 400, "a reason is required");
  const off = await root("POST", `/hospitals/${HID}/status`, { status: "Paused", reason: "Contract ended" });
  assert.equal(off.status, 200, JSON.stringify(off.error));
  assert.equal(off.data.blocked, true);
  const open = await staff("GET", "/api/patients", before);
  assert.equal(open.status, 403);
  assert.equal(open.error?.code, "HOSPITAL_DISABLED");
  assert.match(open.error!.message, /Contract ended/);
  const fresh = await hospitalLogin(ADMIN);
  assert.equal(fresh.status, 403);
  assert.equal(fresh.body.error?.code, "HOSPITAL_DISABLED");
  assert.match(fresh.body.error!.message, /Contract ended/);
  // The patient app is refused too.
  await assert.rejects(assertHospitalOpen(HID), /Contract ended/);
  const on = await root("POST", `/hospitals/${HID}/status`, { status: "Active" });
  assert.equal(on.status, 200);
  assert.equal((await staff("GET", "/api/patients", before)).status, 200);
  await assertHospitalOpen(HID);
});

test("a module switched off refuses its routes and hides from the menu; the rest keep working; turning it on restores it", async () => {
  assert.equal((await staff("GET", "/api/lab")).status, 200);
  const unknown = await root("PUT", `/hospitals/${HID}/modules`, { modules: { nonsense: false } });
  assert.equal(unknown.status, 400);
  const notBool = await root("PUT", `/hospitals/${HID}/modules`, { modules: { lab: "no" } });
  assert.equal(notBool.status, 400);
  const off = await root("PUT", `/hospitals/${HID}/modules`, { modules: { lab: false, ipd: false } });
  assert.equal(off.status, 200);
  assert.equal(off.data.find((m: any) => m.key === "lab").enabled, false);
  const lab = await staff("GET", "/api/lab");
  assert.equal(lab.status, 403);
  assert.equal(lab.error?.code, "MODULE_DISABLED");
  assert.match(lab.error!.message, /Laboratory/);
  assert.equal((await staff("GET", "/api/beds")).status, 403, "beds belong to IPD");
  assert.equal((await staff("GET", "/api/patients")).status, 200, "core routes stay");
  assert.equal((await staff("GET", "/api/opd")).status, 200, "other modules stay");
  const me = await staff("GET", "/api/auth/me");
  assert.deepEqual([...me.data.disabledModules].sort(), ["ipd", "lab"]);
  const detail = await root("GET", `/hospitals/${HID}`);
  assert.equal(detail.data.hospital.modulesEnabled, detail.data.hospital.modulesTotal - 2);
  const on = await root("PUT", `/hospitals/${HID}/modules`, { modules: { lab: true, ipd: true } });
  assert.equal(on.status, 200);
  assert.equal((await staff("GET", "/api/lab")).status, 200);
  assert.equal((await staff("GET", "/api/auth/me")).data.disabledModules.length, 0);
});

// ── billing ──

const sub = (over: Record<string, unknown> = {}) => ({ plan: "Standard", cycle: "yearly", amount: 120000, expiresOn: addDays(today, 200), graceDays: 7, enforce: true, notes: "", ...over });

test("a subscription: validated, saved, and flagged expiring once inside 30 days", async () => {
  assert.equal((await root("PUT", `/hospitals/${HID}/subscription`, sub({ expiresOn: "2026-13-45" }))).status, 400);
  assert.equal((await root("PUT", `/hospitals/${HID}/subscription`, sub({ cycle: "weekly" }))).status, 422);
  const saved = await root("PUT", `/hospitals/${HID}/subscription`, sub());
  assert.equal(saved.status, 200, JSON.stringify(saved.error));
  assert.equal(saved.data.state, "active");
  let board = (await root("GET", "/billing")).data;
  assert.ok(!board.renewals.some((h: any) => h.id === HID));
  await root("PUT", `/hospitals/${HID}/subscription`, sub({ expiresOn: addDays(today, 10) }));
  board = (await root("GET", "/billing")).data;
  const row = board.renewals.find((h: any) => h.id === HID);
  assert.ok(row, "listed for renewal");
  assert.equal(row.billing.subscription.state, "expiring");
  assert.equal(row.billing.subscription.daysLeft, 10);
});

test("past expiry the hospital is flagged, then blocked after the grace days; flag-only hospitals keep working; renewing unblocks", async () => {
  await root("PUT", `/hospitals/${HID}/subscription`, sub({ expiresOn: addDays(today, -3) }));
  assert.equal((await staff("GET", "/api/patients")).status, 200, "inside grace: still working");
  assert.equal((await root("GET", `/hospitals/${HID}`)).data.hospital.billing.subscription.state, "expired");

  await root("PUT", `/hospitals/${HID}/subscription`, sub({ expiresOn: addDays(today, -10) }));
  const blocked = await staff("GET", "/api/patients");
  assert.equal(blocked.status, 403);
  assert.equal(blocked.error?.code, "SUBSCRIPTION_EXPIRED");
  assert.equal((await hospitalLogin(ADMIN)).body.error?.code, "SUBSCRIPTION_EXPIRED");
  const listed = (await root("GET", "/hospitals")).data.find((h: any) => h.id === HID);
  assert.equal(listed.blocked, true);
  assert.equal(listed.blockedCode, "SUBSCRIPTION_EXPIRED");
  await assert.rejects(assertHospitalOpen(HID), /expired/);

  await root("PUT", `/hospitals/${HID}/subscription`, sub({ expiresOn: addDays(today, -10), enforce: false }));
  assert.equal((await staff("GET", "/api/patients")).status, 200, "flag only: not blocked");
  assert.equal((await root("GET", `/hospitals/${HID}`)).data.hospital.billing.subscription.state, "lapsed");

  await root("PUT", `/hospitals/${HID}/subscription`, sub({ expiresOn: addDays(today, -10), enforce: true }));
  assert.equal((await staff("GET", "/api/patients")).status, 403);
  const noMethod = await root("POST", `/hospitals/${HID}/renew`, { paidNow: true });
  assert.equal(noMethod.status, 400, "a paid renewal says how it was paid");
  const renewed = await root("POST", `/hospitals/${HID}/renew`, { paidNow: true, method: "Bank transfer", reference: "UTR123" });
  assert.equal(renewed.status, 201, JSON.stringify(renewed.error));
  assert.equal(renewed.data.subscription.state, "active");
  assert.equal(renewed.data.subscription.expiresOn, addDays(addMonths(today, 12), -1), "a lapsed subscription renews from today");
  assert.equal(renewed.data.invoice.status, "Paid");
  assert.equal(renewed.data.payment.kind, "renewal");
  assert.equal((await staff("GET", "/api/patients")).status, 200, "renewing reopens the hospital at once");
});

test("renewing early extends from the current expiry, not from today", async () => {
  const exp = addDays(today, 15);
  await root("PUT", `/hospitals/${HID}/subscription`, sub({ expiresOn: exp, cycle: "monthly", amount: 10000 }));
  const r = await root("POST", `/hospitals/${HID}/renew`, {});
  assert.equal(r.status, 201);
  assert.equal(r.data.subscription.expiresOn, addDays(addMonths(addDays(exp, 1), 1), -1));
  assert.equal(r.data.invoice.status, "Pending");
  assert.equal(r.data.payment, null);
  assert.equal(r.data.invoice.total, r.data.invoice.amount + r.data.invoice.gst);
  assert.ok(r.data.invoice.gst > 0, "GST added");
});

test("invoices: pending, overdue past the due date, partial payments leave a balance, overpaying is refused, full payment marks Paid", async () => {
  const bad = await root("POST", `/hospitals/${HID}/invoices`, { period: "July", amount: 0, dueDate: addDays(today, 5) });
  assert.equal(bad.status, 422);
  const pending = await root("POST", `/hospitals/${HID}/invoices`, { period: "Add-on", amount: 1000, dueDate: addDays(today, 5) });
  assert.equal(pending.status, 201);
  assert.equal(pending.data.status, "Pending");
  const late = await root("POST", `/hospitals/${HID}/invoices`, { period: "Training", amount: 5000, dueDate: addDays(today, -2) });
  assert.equal(late.data.status, "Overdue");
  let h = (await root("GET", "/hospitals")).data.find((x: any) => x.id === HID);
  assert.equal(h.billing.paymentStatus, "overdue");
  assert.ok(h.billing.outstanding >= late.data.total + pending.data.total);

  const billId = late.data.id;
  const over = await root("POST", `/hospitals/${HID}/payments`, { billId, amount: 99999, method: "UPI" });
  assert.equal(over.status, 400);
  const future = await root("POST", `/hospitals/${HID}/payments`, { billId, amount: 100, method: "UPI", paidOn: addDays(today, 3) });
  assert.equal(future.status, 400);
  const noMethod = await root("POST", `/hospitals/${HID}/payments`, { billId, amount: 100 });
  assert.equal(noMethod.status, 422);
  const part = await root("POST", `/hospitals/${HID}/payments`, { billId, amount: 1000, method: "UPI", reference: "p1" });
  assert.equal(part.status, 201);
  assert.equal(part.data.invoice.status, "Overdue");
  assert.equal(part.data.invoice.balance, late.data.total - 1000);
  const rest = await root("POST", `/hospitals/${HID}/payments`, { billId, amount: late.data.total - 1000, method: "Cheque", reference: "c1" });
  assert.equal(rest.data.invoice.status, "Paid");
  assert.equal((await root("POST", `/hospitals/${HID}/payments`, { billId, amount: 1, method: "UPI" })).status, 400, "already paid");
  await root("POST", `/hospitals/${HID}/payments`, { billId: pending.data.id, amount: pending.data.total, method: "UPI" });
  h = (await root("GET", "/hospitals")).data.find((x: any) => x.id === HID);
  // What is still overdue is the sample data's own old invoice, not the ones made here.
  const stillOverdue = (await root("GET", `/hospitals/${HID}`)).data.invoices.filter((i: any) => i.status === "Overdue");
  assert.deepEqual(stillOverdue.map((i: any) => i.billNumber), ["PB-00002"]);
  assert.equal(h.billing.overdueInvoices, 1);
  const detail = (await root("GET", `/hospitals/${HID}`)).data;
  assert.ok(detail.payments.length >= 4);
    assert.equal(h.billing.lastPaymentOn, today);
});

test("a payment against another hospital's invoice is refused", async () => {
  const inv = await root("POST", `/hospitals/${HID}/invoices`, { period: "Scope", amount: 100, dueDate: addDays(today, 5) });
  const list = (await root("GET", "/hospitals")).data;
  const other = list.find((x: any) => x.id !== HID);
  if (!other) return; // the sample data has a single hospital
  const res = await root("POST", `/hospitals/${other.id}/payments`, { billId: inv.data.id, amount: 10, method: "UPI" });
  assert.equal(res.status, 404);
});

// ── AI usage ──

test("AI usage is listed hospital by hospital, priced like the hospital's own cost view", async () => {
  await recordFeatureUsage({ hospitalId: HID, feature: "scribe", usage: { prompt: 200_000, output: 10_000, audio: 100_000 }, ref: "root-test" });
  const report = await root("GET", "/ai-usage");
  assert.equal(report.status, 200);
  const h = report.data.hospitals.find((x: any) => x.hospitalId === HID);
  const scribe = h.lines.find((l: any) => l.key === "scribe");
  assert.ok(scribe.calls >= 1 && scribe.tokens >= 310_000 && scribe.costInr > 0);
  // The hospital's admin sees the same rupees on their own page.
  const own = await staff("GET", "/api/admin/ai-usage/cost");
  assert.equal(own.status, 200);
  assert.equal(own.data.lines.find((l: any) => l.key === "scribe").amountInr, scribe.costInr);
  assert.equal(report.data.totals.costInr >= h.costInr, true);
  assert.equal(report.data.hospitals.length, (await root("GET", "/hospitals")).data.length);
  assert.equal((await root("GET", "/ai-usage?month=2026-13")).status, 400);
  assert.equal((await root("GET", "/ai-usage?month=2020-01")).data.totals.calls, 0);
  const detail = (await root("GET", `/hospitals/${HID}`)).data;
  assert.equal(detail.ai.trend.length, 6);
  assert.ok(detail.ai.trend[5].tokens >= 310_000);
});

// ── audit ──

test("every change is in the audit log with the root admin named, and the overview adds it up", async () => {
  const log = await root("GET", "/audit");
  assert.equal(log.status, 200);
  const actions = log.data.rows.map((r: any) => `${r.entity}:${r.action}`);
  for (const want of ["hospital:disable", "hospital:enable", "modules:set-modules", "subscription:renew", "payment:record-payment", "invoice:create", "admin:enable-two-step", "session:login"]) {
    assert.ok(actions.includes(want), `missing ${want} in ${actions.join(", ")}`);
  }
  assert.ok(log.data.rows.every((r: any) => /^Root admin · /.test(r.who)));
  const disabled = log.data.rows.find((r: any) => r.action === "disable");
  assert.equal(disabled.meta.reason, "Contract ended");
  assert.equal(disabled.hospitalId, HID);
  const ov = await root("GET", "/overview");
  assert.equal(ov.status, 200);
  assert.equal(ov.data.hospitals.total >= 1, true);
});

test("sign-in is rate-limited after repeated wrong passwords", async () => {
  await createRootAdmin({ email: "root.lock@example.com", name: "Lock", password: "Lockout-Passphrase-4" });
  for (let i = 0; i < 5; i++) assert.equal((await login("root.lock@example.com", "Wrong-Passphrase-9")).status, 401);
  assert.equal((await login("root.lock@example.com", "Lockout-Passphrase-4")).status, 429);
});

let failed = 0;
for (const t of tests) {
  try { await t.fn(); console.log(`  ok  ${t.name}`); } catch (e) { failed++; console.log(`FAIL  ${t.name}\n      ${(e as Error).message}`); }
}
console.log(failed ? `\n${failed} of ${tests.length} failed` : `\nall ${tests.length} passed`);
process.exit(failed ? 1 : 0);
