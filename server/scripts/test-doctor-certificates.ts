/**
 * Tests for doctor certificate uploads: who may upload and open them, file checks and hospital isolation. In-memory.
 *
 *   npm run test:doctor-certificates
 */
import assert from "node:assert/strict";

Object.assign(process.env, { DATABASE_DRIVER: "memory", SESSION_SECRET: "test-session-secret-0123456789abcdef", LOG_LEVEL: "error" });

const { createApp } = await import("@/app");
const { usersRepo, doctorsRepo } = await import("@/repositories");
const { hashPassword } = await import("@/auth/password");
const { app } = await createApp();

const PASSWORD = "Samvaad@123";
const ADMIN = "kevin.carter@samvaadhospital.in";
const PHARMACIST = "arun.tiwari@samvaadhospital.in";
const OUTSIDER = "someone@other-hospital.test";

await usersRepo.count(); // make sure the store is seeded
await usersRepo.create({ hospital_id: 999, radiology_center_id: null, lab_center_id: null, name: "Other Hospital Person", email: OUTSIDER, password_hash: await hashPassword(PASSWORD), role: "Super Admin", status: "Active", doctor_id: null });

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

const doctor = (await doctorsRepo.listRows({ unpaged: true })).rows.find((d) => d.hospital_id === 1)!;
const path = `/api/doctors/${doctor.id}/certificates`;

async function send(email: string | null, kind: string, bytes: string, name = "cert.pdf") {
  if (email) await call(email, "GET", "/doctors"); // signs in
  const body = new FormData();
  body.append("file", new File([bytes], name, { type: "application/pdf" }));
  const res = await app.fetch(new Request(`http://localhost${path}/${kind}`, { method: "POST", headers: email ? { cookie: cookies.get(email)! } : {}, body }));
  return res.status;
}
const open = (email: string, kind: string) => app.fetch(new Request(`http://localhost${path}/${kind}`, { headers: { cookie: cookies.get(email)! } }));

assert.equal(await send(null, "degree", "%PDF-1.4"), 401);
assert.equal(await send(PHARMACIST, "degree", "%PDF-1.4"), 403);
assert.equal(await send(OUTSIDER, "degree", "%PDF-1.4"), 404);
assert.equal(await send(ADMIN, "passport", "%PDF-1.4"), 404);
assert.equal(await send(ADMIN, "degree", "<script>alert(1)</script>"), 400);
console.log("  ok  strangers, other kinds and disguised files are refused");

assert.equal(await send(ADMIN, "degree", "%PDF-1.4 degree"), 201);
const got = await open(ADMIN, "degree");
assert.equal(got.status, 200);
assert.equal(got.headers.get("content-type"), "application/pdf");
assert.equal(await got.text(), "%PDF-1.4 degree");
assert.equal((await open(ADMIN, "registration")).status, 404);
assert.equal((await open(PHARMACIST, "degree")).status, 403);
assert.equal((await open(OUTSIDER, "degree")).status, 404);
const listed = await call(ADMIN, "GET", `/doctors/${doctor.id}`);
assert.deepEqual(listed.data.certificates, { registration: null, degree: "cert.pdf" });
assert.ok(!JSON.stringify(listed.data).includes((await doctorsRepo.getRow(doctor.id))!.certificates!.degree!.key));
console.log("  ok  the admin uploads and opens; others cannot; the storage key stays on the server");
console.log("\n2 passed");
process.exit(0);
