/**
 * Tests for handwritten prescriptions (POST /api/prescriptions/handwritten): who may write one, what may be saved, hospital
 * isolation, and that patient copies leave them out. In-process, in-memory.
 *
 *   npm run test:handwritten-rx
 */
import assert from "node:assert/strict";

Object.assign(process.env, { DATABASE_DRIVER: "memory", SESSION_SECRET: "test-session-secret-0123456789abcdef", LOG_LEVEL: "error" });

const { createApp } = await import("@/app");
const { usersRepo, patientsRepo, doctorsRepo, prescriptionInkRepo, prescriptionsRepo } = await import("@/repositories");
const { hashPassword } = await import("@/auth/password");
const { portalPrescriptions, portalPrescription } = await import("@/services/portal-prescriptions-service");
const { handwrittenPdf } = await import("@/services/handwritten-rx-pdf");
const { deflateSync, crc32 } = await import("node:zlib");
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

/** The smallest header a real PNG has, with the given size. */
function png(width = 1247, height = 1763) {
  const b = Buffer.alloc(33);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(b);
  b.writeUInt32BE(13, 8);
  b.write("IHDR", 12);
  b.writeUInt32BE(width, 16);
  b.writeUInt32BE(height, 20);
  return `data:image/png;base64,${b.toString("base64")}`;
}

const patient = (await patientsRepo.listRows({ unpaged: true })).rows.find((p) => p.hospital_id === 1)!;
const doctor = (await doctorsRepo.listRows({ unpaged: true })).rows.find((d) => d.hospital_id === 1)!;
const good = { patientId: patient.id, doctorId: doctor.id, pages: [png()], paper: "plain" };
const post = (email: string | null, body: unknown) => call(email, "POST", "/prescriptions/handwritten", body);

let passed = 0;
async function test(name: string, fn: () => Promise<void>) {
  await fn();
  passed++;
  console.log(`  ok  ${name}`);
}

await test("signed-out and read-only accounts cannot write", async () => {
  assert.equal((await post(null, good)).status, 401);
  assert.equal((await post(PHARMACIST, good)).status, 403);
});

let rxId = 0;
await test("saves the pages and gives them back", async () => {
  const res = await post(ADMIN, good);
  assert.equal(res.status, 201);
  assert.equal(res.data.handwritten, true);
  assert.equal(res.data.diagnosis, "Handwritten prescription");
  rxId = res.data.id;
  const read = await call(ADMIN, "GET", `/prescriptions/${rxId}`);
  assert.deepEqual(read.data.ink, { paper: "plain", pages: good.pages });
  assert.equal((await call(PHARMACIST, "GET", `/prescriptions/${rxId}`)).status, 200);
});

await test("refuses anything that is not a sensible PNG", async () => {
  const bad: unknown[] = [
    [], ["hello"], [`data:image/svg+xml;base64,PHN2Zz4=`], [`data:image/png;base64,${Buffer.from("<script>alert(1)</script>........").toString("base64")}`],
    [`${png()}"><img>`], [png(9000, 9000)], [png(), png(), png(), png(), png()], [`${png()}${"A".repeat(700_000)}`],
  ];
  for (const pages of bad) assert.equal((await post(ADMIN, { ...good, pages })).status, 400, JSON.stringify(pages).slice(0, 60));
});

await test("another hospital cannot use these patients or read the pages", async () => {
  assert.equal((await post(OUTSIDER, good)).status, 404);
  assert.equal((await call(OUTSIDER, "GET", `/prescriptions/${rxId}`)).status, 404);
});

await test("a typed prescription cannot claim to be handwritten", async () => {
  const res = await call(ADMIN, "POST", "/prescriptions", { patientName: patient.name, diagnosis: "Fever", handwritten: true });
  assert.equal(res.status, 201);
  assert.equal(res.data.handwritten, false);
});

/** A complete 4 x 4 transparent picture, as a canvas would make it. */
function realPng() {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(4, 0);
  head.writeUInt32BE(4, 4);
  head[8] = 8;
  head[9] = 6;
  const file = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(Buffer.alloc(4 * 17))), chunk("IEND", Buffer.alloc(0))]);
  return `data:image/png;base64,${file.toString("base64")}`;
}

await test("the patient sees it and gets a PDF; nobody else does", async () => {
  const made = await post(ADMIN, { ...good, pages: [realPng(), realPng()] });
  assert.equal(made.status, 201);
  const id = made.data.id as number;
  assert.equal((await portalPrescriptions(patient.id, 1, 100)).find((r) => r.id === id)?.handwritten, true);
  assert.equal((await portalPrescription(id, patient.id, "English")).handwritten, true);
  const pdf = (await handwrittenPdf(patient.id, id)).data.toString("latin1");
  assert.ok(pdf.startsWith("%PDF-") && pdf.includes("/Count 2") && pdf.includes("/SMask"));
  const other = (await patientsRepo.listRows({ unpaged: true })).rows.find((p) => p.hospital_id === 1 && p.id !== patient.id)!;
  await assert.rejects(handwrittenPdf(other.id, id));
  await prescriptionsRepo.update(id, { status: "Draft" });
  await assert.rejects(handwrittenPdf(patient.id, id));
});

await test("deleting the prescription deletes the pages", async () => {
  assert.equal((await call(ADMIN, "DELETE", `/prescriptions/${rxId}`)).status, 204);
  const { rows } = await prescriptionInkRepo.listRows({ unpaged: true, filters: [{ column: "prescription_id", op: "eq", value: rxId }] });
  assert.equal(rows.length, 0);
});

console.log(`\n${passed} passed`);
process.exit(0);
