/**
 * Tests for discharge summaries: who may write, read, finalise and reopen one, what the records suggest, and hospital isolation.
 * In-process, in-memory.
 *
 *   npm run test:discharge-summary
 */
import assert from "node:assert/strict";

Object.assign(process.env, { DATABASE_DRIVER: "memory", SESSION_SECRET: "test-session-secret-0123456789abcdef", LOG_LEVEL: "error" });

const { createApp } = await import("@/app");
const { usersRepo, ipdRepo, patientsRepo } = await import("@/repositories");
const { hashPassword } = await import("@/auth/password");
const { app } = await createApp();

const PASSWORD = "Samvaad@123";
const ADMIN = "kevin.carter@samvaadhospital.in";
const PHARMACIST = "arun.tiwari@samvaadhospital.in";
const NURSE = "rekha.menon@samvaadhospital.in";
const OUTSIDER = "someone@other-hospital.test";

await usersRepo.count();
await usersRepo.create({ hospital_id: 999, radiology_center_id: null, lab_center_id: null, name: "Other", email: OUTSIDER, password_hash: await hashPassword(PASSWORD), role: "Super Admin", status: "Active", doctor_id: null });

const cookies = new Map<string, string>();
async function call(email: string | null, method: string, path: string, body?: unknown) {
  const headers: Record<string, string> = {};
  if (email) {
    if (!cookies.has(email)) {
      const res = await app.fetch(new Request("http://localhost/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: PASSWORD }) }));
      assert.equal(res.status, 200, `login ${email}`);
      cookies.set(email, (res.headers.get("set-cookie") ?? "").split(";")[0]);
    }
    headers.cookie = cookies.get(email)!;
  }
  if (body !== undefined) headers["content-type"] = "application/json";
  const res = await app.fetch(new Request(`http://localhost/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }));
  const parsed = (await res.json().catch(() => null)) as { data?: any } | null;
  return { status: res.status, data: parsed?.data };
}

const admission = (await ipdRepo.listRows({ unpaged: true })).rows.find((a) => a.hospital_id === 1)!;
assert.ok(admission, "seed has an admission");
const path = `/ipd/${admission.id}/discharge-summary`;

let passed = 0;
async function test(name: string, fn: () => Promise<void>) {
  await fn();
  passed++;
  console.log(`  ok  ${name}`);
}

let content: Record<string, string> = {};
await test("suggests the records and leaves the doctor's parts empty", async () => {
  const res = await call(ADMIN, "GET", path);
  assert.equal(res.status, 200);
  assert.equal(res.data.status, "Not started");
  assert.equal(res.data.facts.patientName.length > 0, true);
  assert.equal(res.data.suggested.finalDiagnosis, "");
  assert.equal(res.data.suggested.conditionOnDischarge, "");
  content = res.data.suggested;
});

await test("signed-out, other departments, nurses and other hospitals cannot write", async () => {
  const body = { content, version: 0 };
  assert.equal((await call(null, "GET", path)).status, 401);
  assert.equal((await call(PHARMACIST, "GET", path)).status, 403);
  assert.equal((await call(NURSE, "PUT", path, body)).status, 403);
  assert.equal((await call(OUTSIDER, "GET", path)).status, 404);
  assert.equal((await call(OUTSIDER, "PUT", path, body)).status, 404);
  assert.ok(!(await call(OUTSIDER, "GET", "/discharge-summaries")).data.some((r: { admissionId: number }) => r.admissionId === admission.id));
});

await test("saves a draft and refuses a stale or wrong save", async () => {
  const res = await call(ADMIN, "PUT", path, { content: { ...content, extra: "dropped" }, version: 0 });
  assert.equal(res.status, 200);
  assert.equal(res.data.status, "Draft");
  assert.equal(res.data.content.extra, undefined);
  assert.equal((await call(ADMIN, "PUT", path, { content, version: 0 })).status, 409);
  assert.equal((await call(ADMIN, "PUT", path, { content: { ...content, followUp: "x".repeat(9000) }, version: 1 })).status, 400);
});

const full = () => ({ ...content, allergies: "None", finalDiagnosis: "DKA", clinicalHistory: "h", courseOfIllness: "c", dischargeTreatment: "t", conditionOnDischarge: "Stable", dischargeAdvice: "a" });

await test("cannot be finalised with required parts empty; once final it is frozen", async () => {
  assert.equal((await call(ADMIN, "PUT", path, { content, version: 1, finalise: true })).status, 400);
  const res = await call(ADMIN, "PUT", path, { content: full(), version: 1, finalise: true });
  assert.equal(res.data.status, "Final");
  const name = res.data.facts.patientName;
  await patientsRepo.update(admission.patient_id!, { name: "Renamed Later" });
  assert.equal((await call(ADMIN, "GET", path)).data.facts.patientName, name);
  assert.equal((await call(ADMIN, "PUT", path, { content: full(), version: 2 })).status, 409);
});

await test("only the Super Admin reopens it", async () => {
  assert.equal((await call(NURSE, "POST", `${path}/reopen`)).status, 403);
  assert.equal((await call(ADMIN, "POST", `${path}/reopen`)).data.status, "Draft");
});

console.log(`\n${passed} passed`);
process.exit(0);
