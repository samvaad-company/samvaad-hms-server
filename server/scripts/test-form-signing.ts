/**
 * Tests for signatures and stamps on claim and pre-auth forms: only a role with the "signing" permission can see saved signatures or
 * place them, saved ones are copied onto the form by the server, every placement records who and when (and is audited), places are kept
 * per patient form, no hospital sees another's, and the PDF prints each one where it was put, on turned and cropped pages too.
 * In-process, in-memory.
 *
 *   npm run test:form-signing
 */
import assert from "node:assert/strict";

Object.assign(process.env, {
  DATABASE_DRIVER: "memory",
  SESSION_SECRET: "test-session-secret-0123456789abcdef",
  PORTAL_API_KEY: "test-portal-key-0123456789",
  LOG_LEVEL: process.env.TEST_LOG_LEVEL || "error",
});

const { createApp } = await import("@/app");
const { auditRepo, ipdRepo, patientsRepo, usersRepo } = await import("@/repositories");
const { applyMarks } = await import("@shared/lib/signing/apply");
const { PDFDocument, degrees } = await import("../../node_modules/pdf-lib/cjs/index.js");
const { app } = await createApp();

async function request(method: string, path: string, opts: { body?: unknown; headers?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  let body: string | undefined;
  if (opts.body !== undefined) { body = JSON.stringify(opts.body); headers["content-type"] = "application/json"; }
  const res = await app.fetch(new Request(`http://localhost${path}`, { method, headers, body }));
  const parsed = (await res.json().catch(() => null)) as { data?: any; error?: { code: string; message: string; details?: any } } | null;
  return { status: res.status, data: parsed?.data, error: parsed?.error, headers: res.headers };
}
const cookies = new Map<string, string>();
async function as(email: string, method: string, path: string, body?: unknown) {
  if (!cookies.has(email)) {
    const login = await request("POST", "/api/auth/login", { body: { email, password: "Samvaad@123" } });
    assert.equal(login.status, 200, `login ${email}: ${JSON.stringify(login.error)}`);
    cookies.set(email, (login.headers.get("set-cookie") ?? "").split(";")[0]);
  }
  return request(method, path, { body, headers: { cookie: cookies.get(email)! } });
}

const ADMIN = "kevin.carter@samvaadhospital.in";
const DOCTOR = "sophia.adams@samvaadhospital.in";
const BILLING = "kavitha.krishnan@samvaadhospital.in";
const NURSE = "rekha.menon@samvaadhospital.in";
const OTHER_HOSPITAL = "admin@sunrisehospital.in";
const DESK = "insurance.desk@samvaadhospital.in";

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

const users = (await usersRepo.listRows({ unpaged: true } as never)).rows as any[];
const admin = users.find((u) => u.email === ADMIN)!;
const doctorUser = users.find((u) => u.email === DOCTOR)!;
const hospitalId = admin.hospital_id as number;
const DOCTOR_ID = doctorUser.doctor_id as number;
const { id: _drop, ...template } = admin;
await usersRepo.create({ ...template, email: DESK, name: "Isha Desk", role: "Insurance Exec", staff_id: null, doctor_id: null });

const patient = (await patientsRepo.create({ hospital_id: hospitalId, patient_code: "PA-SIGN-1", name: "Signing Test Patient", age: 40, gender: "Female", phone: "9200011111", reason: "Fever", doctor_id: DOCTOR_ID, doctor: "Dr. Sophia Adams", status: "Completed", visit_date: "2026-11-01", visit_time: "10:00 AM" })) as any;
const admission = (await ipdRepo.create({ hospital_id: hospitalId, patient_id: patient.id, patient_name: patient.name, doctor_id: DOCTOR_ID, doctor: "Dr. Sophia Adams", status: "Admitted", payer: "Star Health", admission_date: "2026-12-01", diagnosis: "Dengue" } as never)) as any;

const claim = `/api/form-signing/claim/${admission.id}?formKey=star-health`;
const mark = (id: string, imageId: string | null, extra: Record<string, unknown> = {}) => ({ id, imageId, kind: "hospital_stamp", label: "", page: 0, x: 0.1, y: 0.2, w: 0.2, h: 0.1, ...extra });
const save = (who: string, version: number, marks: unknown[], newImages: unknown[] = [], url = claim) => as(who, "PUT", url, { version, marks, newImages, takenOver: [] });
const audits = async (action: string) => ((await auditRepo.listRows({ unpaged: true } as never)).rows as any[]).filter((a) => a.action === action);

const tests: { name: string; fn: () => Promise<void> }[] = [];
const test = (name: string, fn: () => Promise<void>) => tests.push({ name, fn });

let stampId = 0, signatureId = 0;

test("only the admin and the insurance desk can save signatures and stamps", async () => {
  for (const who of [DOCTOR, BILLING, NURSE]) assert.equal((await as(who, "PUT", "/api/form-signing/library", { kind: "hospital_stamp", image: PNG })).status, 403, who);
  const stamp = await as(DESK, "PUT", "/api/form-signing/library", { kind: "hospital_stamp", image: PNG });
  assert.equal(stamp.status, 200, JSON.stringify(stamp.error));
  const made = await as(ADMIN, "PUT", "/api/form-signing/library", { kind: "doctor_signature", doctorId: DOCTOR_ID, image: PNG });
  assert.equal(made.status, 200, JSON.stringify(made.error));
  stampId = made.data.find((i: any) => i.kind === "hospital_stamp").assetId;
  const sig = made.data.find((i: any) => i.kind === "doctor_signature");
  assert.equal(sig.own, false);
  assert.equal(sig.doctorId, DOCTOR_ID);
  signatureId = sig.assetId;
  assert.equal((await as(ADMIN, "PUT", "/api/form-signing/library", { kind: "doctor_signature", doctorId: DOCTOR_ID, image: "data:image/webp;base64,AAAA" })).status, 422, "only PNG or JPEG, which the PDF can print");
});

test("a doctor's own signature is kept apart and nobody else can change or remove it", async () => {
  assert.equal((await as(DOCTOR, "PUT", "/api/signature-assets", { kind: "doctor_signature", image: PNG })).status, 200);
  const list = (await as(DESK, "GET", claim)).data.library as any[];
  const own = list.find((i) => i.own && i.doctorId === DOCTOR_ID);
  assert.ok(own, "the desk can use the doctor's own signature");
  assert.equal((await as(DESK, "DELETE", `/api/form-signing/library?assetId=${own.assetId}`)).status, 403);
  assert.equal(list.filter((i) => i.kind === "doctor_signature" && i.doctorId === DOCTOR_ID).length, 2, "saving for a doctor did not overwrite theirs");
});

test("others who can open the form get no saved signatures and cannot place any", async () => {
  const seen = await as(BILLING, "GET", claim);
  assert.equal(seen.status, 200);
  assert.equal(seen.data.canSign, false);
  assert.deepEqual(seen.data.library, []);
  assert.equal((await save(BILLING, 0, [mark("m1", "a")], [{ id: "a", assetId: stampId }])).status, 403);
  assert.equal((await as(NURSE, "GET", claim)).status, 403, "a role with no insurance access cannot open it");
});

test("the same picture goes in several places, each recorded with who and when", async () => {
  const r = await save(DESK, 0, [mark("m1", "a"), mark("m2", "a", { page: 2, x: 0.5 }), mark("d1", "s")], [{ id: "a", assetId: stampId }, { id: "s", assetId: signatureId }]);
  assert.equal(r.status, 200, JSON.stringify(r.error));
  assert.equal(r.data.version, 1);
  assert.equal(r.data.marks.length, 3);
  assert.equal(r.data.images.length, 2);
  for (const m of r.data.marks) { assert.equal(m.placedBy, "Isha Desk"); assert.ok(!Number.isNaN(Date.parse(m.placedAt))); }
  assert.equal(r.data.marks[2].kind, "doctor_signature", "the kind comes from the saved picture, not from the browser");
  assert.equal((await audits("form_signing.place")).length, 3);
});

const notes = async (who: string) => ((await as(who, "GET", "/api/notifications")).data.items as any[]).filter((n) => n.kind === "form_signature_used");

test("the doctor is told when someone else puts their signature on a form, once per save", async () => {
  const mine = await notes(DOCTOR);
  assert.equal(mine.length, 1);
  assert.equal(mine[0].title, "Your signature was put on a form");
  assert.match(mine[0].body, /Isha Desk put it in 1 place: Signing Test Patient · Star Health/);
  assert.equal(mine[0].link, `/claim-forms/${admission.id}`);
  assert.equal((await notes(ADMIN)).length, 0, "a hospital stamp, or nobody's signature, tells no one");
});

test("moving and removing are recorded; who placed it is kept and cannot be forged", async () => {
  const before = (await as(ADMIN, "GET", claim)).data;
  const [m1, m2] = before.marks;
  const r = await save(ADMIN, 1, [m1, { ...m2, x: 0.6, placedBy: "Someone Else" }]);
  assert.equal(r.status, 200, JSON.stringify(r.error));
  assert.equal(r.data.marks.length, 2);
  assert.equal(r.data.marks[0].movedBy, undefined);
  assert.equal(r.data.marks[1].placedBy, "Isha Desk");
  assert.equal(r.data.marks[1].movedBy, admin.name);
  assert.equal(r.data.images.length, 1, "a picture no longer used is dropped from the form");
  assert.equal((await audits("form_signing.move")).length, 1);
  assert.equal((await notes(DOCTOR)).length, 1, "moving and removing send nothing more");
  assert.equal((await audits("form_signing.remove")).length, 1);
});

test("a save made on an out-of-date copy is refused", async () => {
  assert.equal((await save(DESK, 1, [])).status, 409);
});

test("bad placements and made-up signatures are refused", async () => {
  const v = (await as(ADMIN, "GET", claim)).data.version;
  assert.equal((await save(ADMIN, v, [mark("x", "a", { x: 0.9, w: 0.2 })])).status, 422, "off the page");
  assert.equal((await save(ADMIN, v, [mark("x", "zzz")])).status, 422, "a picture that is not on the form");
  assert.equal((await save(ADMIN, v, [mark("x", "f")], [{ id: "f", kind: "doctor_signature", name: "Fake", image: PNG }])).status, 422, "a doctor's signature can't be sent up by the browser");
  assert.equal((await save(ADMIN, v, [mark("x", "f")], [{ id: "f", assetId: 999999 }])).status, 422);
  assert.equal((await save(ADMIN, v, [mark("x", null, { kind: "extra", label: "" })])).status, 422, "an empty box needs a name or role");
});

test("patient and extra signatures: with a name or role, or an empty box to sign by hand", async () => {
  const cur = (await as(DESK, "GET", claim)).data;
  const r = await save(DESK, cur.version, [...cur.marks, mark("p1", "p", { y: 0.5 }), mark("e1", "e", { y: 0.65, label: "Witness: R. Rao" }), mark("e2", null, { kind: "extra", label: "Relative", y: 0.8 })],
    [{ id: "p", kind: "patient", name: "Patient", image: PNG }, { id: "e", kind: "extra", name: "Witness: R. Rao", image: PNG }]);
  assert.equal(r.status, 200, JSON.stringify(r.error));
  const by = Object.fromEntries(r.data.marks.map((m: any) => [m.id, m]));
  assert.equal(by.p1.kind, "patient");
  assert.equal(by.e1.label, "Witness: R. Rao");
  assert.equal(by.e2.imageId, null);
});

test("a patient's signature stays with the form until it is deleted from it", async () => {
  const cur = (await as(DESK, "GET", claim)).data;
  const patientPicture = cur.images.find((i: any) => i.kind === "patient").id;
  const others = cur.marks.filter((m: any) => m.imageId !== patientPicture);
  const kept = await save(DESK, cur.version, others);
  assert.equal(kept.status, 200, JSON.stringify(kept.error));
  assert.ok(kept.data.images.some((i: any) => i.id === patientPicture), "taken off the page, it is still there to place again");
  const drop = (who: string, version: number, marks: unknown[]) => as(who, "PUT", claim, { version, marks, newImages: [], takenOver: [], dropImages: [patientPicture] });
  assert.equal((await drop(BILLING, kept.data.version, others)).status, 403);
  assert.equal((await drop(DESK, kept.data.version, [...others, mark("p2", patientPicture)])).status, 422, "it can't be deleted and used in the same save");
  const gone = await drop(DESK, kept.data.version, others);
  assert.equal(gone.status, 200, JSON.stringify(gone.error));
  assert.ok(!gone.data.images.some((i: any) => i.id === patientPicture));
  assert.equal((await audits("form_signing.delete_signature")).length, 1);
});

test("places belong to that patient's form and that insurer's layout", async () => {
  assert.equal((await as(ADMIN, "GET", `/api/form-signing/claim/${admission.id}?formKey=hdfc-ergo`)).data.marks.length, 0);
  assert.equal((await as(ADMIN, "GET", `/api/form-signing/claim/${admission.id}?formKey=nope`)).status, 422);
});

test("removing or replacing a saved stamp leaves forms already signed as they were", async () => {
  assert.equal((await as(ADMIN, "DELETE", `/api/form-signing/library?assetId=${stampId}`)).status, 200);
  const cur = (await as(ADMIN, "GET", claim)).data;
  assert.ok(cur.images.some((i: any) => i.kind === "hospital_stamp" && i.image === PNG));
});

test("another hospital cannot see or change the form's signatures or the saved pictures", async () => {
  assert.ok([403, 404].includes((await as(OTHER_HOSPITAL, "GET", claim)).status));
  assert.ok([403, 404].includes((await save(OTHER_HOSPITAL, 0, [])).status));
  assert.ok([403, 404].includes((await as(OTHER_HOSPITAL, "DELETE", `/api/form-signing/library?assetId=${signatureId}`)).status));
});

test("the hospital's admin can take the permission away, or give it to another role", async () => {
  const levels = async (role: string, signing: string) => {
    const r = await as(ADMIN, "PUT", "/api/admin/role-access", { role, levels: { signing } });
    assert.equal(r.status, 200, JSON.stringify(r.error));
  };
  await levels("Insurance Exec", "none");
  const cur = (await as(DESK, "GET", claim)).data;
  assert.equal(cur.canSign, false);
  assert.deepEqual(cur.library, []);
  assert.equal((await save(DESK, cur.version, [])).status, 403);
  await levels("Billing Exec", "write");
  assert.equal((await as(BILLING, "GET", claim)).data.canSign, true);
  await levels("Billing Exec", "none");
  await levels("Insurance Exec", "write");
  assert.equal((await as(DESK, "GET", claim)).data.canSign, true);
});

test("on a pre-auth form, a picture already on it can be moved by hand", async () => {
  const form = (await as(ADMIN, "POST", "/api/preauth", { formKey: "icici-lombard", patientId: patient.id, admissionId: admission.id })).data;
  assert.equal((await as(DESK, "PUT", `/api/preauth/${form.id}/patient-signature`, { image: PNG })).status, 200);
  const url = `/api/form-signing/preauth/${form.id}`;
  const r = await as(DESK, "PUT", url, { version: 0, takenOver: ["patientSignature"], newImages: [{ id: "ps", auto: "patientSignature" }], marks: [mark("m1", "ps")] });
  assert.equal(r.status, 200, JSON.stringify(r.error));
  assert.deepEqual(r.data.takenOver, ["patientSignature"]);
  assert.equal(r.data.marks[0].kind, "patient");
  assert.equal((await as(DESK, "PUT", url, { version: 1, takenOver: [], newImages: [{ id: "h", auto: "hospitalStamp" }], marks: [mark("m2", "h")] })).status, 422, "the form carries no hospital stamp yet");
  // The treating doctor sees it but, without the permission, cannot change it.
  const doctorView = await as(DOCTOR, "GET", url);
  assert.equal(doctorView.data.canSign, false);
  assert.equal(doctorView.data.marks.length, 1);
  assert.equal((await as(DOCTOR, "PUT", url, { version: 1, marks: [], newImages: [], takenOver: [] })).status, 403);
});

/** The corners an image is drawn with, read back from the page's drawing instructions (in the PDF's own coordinates). */
async function drawn(bytes: Uint8Array, pageNo: number): Promise<{ viewport: any; boxes: [number, number, number, number][] }> {
  const pdfjs = (await import("../../node_modules/pdfjs-dist/legacy/build/pdf.mjs" as string)) as any;
  const doc = await pdfjs.getDocument({ data: bytes.slice() }).promise;
  const page = await doc.getPage(pageNo);
  const { fnArray, argsArray } = await page.getOperatorList();
  const mul = (a: number[], b: number[]) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  let m = [1, 0, 0, 1, 0, 0];
  const stack: number[][] = [], boxes: [number, number, number, number][] = [];
  const viewport = page.getViewport({ scale: 1 });
  fnArray.forEach((fn: number, i: number) => {
    if (fn === pdfjs.OPS.save) stack.push(m);
    else if (fn === pdfjs.OPS.restore) m = stack.pop()!;
    else if (fn === pdfjs.OPS.transform) m = mul(m, argsArray[i]);
    else if (fn === pdfjs.OPS.paintImageXObject) {
      const pts = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => viewport.convertToViewportPoint(m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]));
      const xs = pts.map((p: number[]) => p[0]), ys = pts.map((p: number[]) => p[1]);
      boxes.push([Math.min(...xs) / viewport.width, Math.min(...ys) / viewport.height, (Math.max(...xs) - Math.min(...xs)) / viewport.width, (Math.max(...ys) - Math.min(...ys)) / viewport.height]);
    }
  });
  return { viewport, boxes };
}

test("the PDF prints each one exactly where it was dropped, on turned and cropped pages too", async () => {
  const doc = await PDFDocument.create();
  for (const turn of [0, 90, 180, 270]) doc.addPage([600, 800]).setRotation(degrees(turn));
  const cropped = doc.addPage([600, 800]);
  cropped.setCropBox(30, 40, 500, 700);
  const blank = new Uint8Array(await doc.save());
  const images = [{ id: "a", kind: "hospital_stamp" as const, name: "Stamp", image: PNG }];
  // A square picture in a box that is square on the page, so it fills the box exactly.
  const sizes = [[600, 800], [800, 600], [600, 800], [800, 600], [500, 700]];
  const marks = sizes.map(([W, H], page) => ({ id: `m${page}`, imageId: "a", kind: "hospital_stamp" as const, label: "", page, x: 0.15, y: 0.6, w: 100 / W, h: 100 / H }));
  const out = await applyMarks(blank, marks, images);
  for (const m of marks) {
    const { boxes } = await drawn(out, m.page + 1);
    assert.equal(boxes.length, 1, `page ${m.page + 1} has the picture`);
    boxes[0].forEach((v, i) => assert.ok(Math.abs(v - [m.x, m.y, m.w, m.h][i]) < 0.002, `page ${m.page + 1}: ${boxes[0].map((n) => n.toFixed(3))} should be ${[m.x, m.y, m.w, m.h].map((n) => n.toFixed(3))}`));
  }
});

let failed = 0;
for (const t of tests) {
  try { await t.fn(); console.log(`  PASS  ${t.name}`); }
  catch (e) { failed++; console.log(`  FAIL  ${t.name}\n        ${(e as Error).message.split("\n").join("\n        ")}`); }
}
console.log(`\n${tests.length - failed}/${tests.length} passed`);
process.exit(failed ? 1 : 0);
