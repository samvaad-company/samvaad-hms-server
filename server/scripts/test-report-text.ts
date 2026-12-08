/**
 * Tests for the text of lab and radiology reports, and for who can get at report files: an upload must be the uploader's own file for
 * that test; its text is read into a draft that only report handlers see; checked text becomes a PDF; the original is never touched;
 * patients get the typed copy with the original after it; and nobody reaches another hospital's report. In-process, in-memory, with
 * Storage and the AI reader stood in for.
 *
 *   npm run test:report-text
 */
import assert from "node:assert/strict";
import { PDFDocument, StandardFonts } from "pdf-lib";

Object.assign(process.env, {
  DATABASE_DRIVER: "memory",
  SESSION_SECRET: "test-session-secret-0123456789abcdef",
  PORTAL_API_KEY: "test-portal-key-0123456789",
  FIREBASE_STORAGE_BUCKET: "test-bucket",
  GEMINI_API_KEY: "",
  LOG_LEVEL: process.env.TEST_LOG_LEVEL || "error",
});

const { createApp } = await import("@/app");
const { auditRepo, labRepo, radiologyRepo, patientsRepo, reportTextsRepo, usersRepo } = await import("@/repositories");
const { setReportAiReader } = await import("@/services/report-text-reader");
const { app } = await createApp();

// ── Storage stand-in ─────────────────────────────────────────────────────────
const files = new Map<string, { data: Buffer; type: string }>();
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (!url.startsWith("https://firebasestorage.googleapis.com/")) return realFetch(input, init);
  const file = files.get(url);
  return file ? new Response(new Uint8Array(file.data), { headers: { "content-type": file.type } }) : new Response("no", { status: 404 });
}) as typeof fetch;

let uploads = 0;
function stored(uid: number, kind: string, testId: number, data: Buffer, type: string, name: string, bucket = "test-bucket") {
  const url = `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(`reports/v2/${uid}/${kind}/${testId}/${++uploads}-${name}`)}?alt=media&token=t${uploads}`;
  files.set(url, { data, type });
  return { fileName: name, fileUrl: url };
}

async function typedPdf(rows: [string, string, string][]): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  page.drawText("HAEMATOLOGY - COMPLETE BLOOD COUNT", { x: 50, y: 780, size: 12, font });
  rows.forEach((r, i) => r.forEach((cell, c) => page.drawText(cell, { x: [50, 260, 380][c], y: 740 - i * 18, size: 10, font })));
  return Buffer.from(await doc.save());
}
const scanPdf = async () => { const d = await PDFDocument.create(); d.addPage([595, 842]); return Buffer.from(await d.save()); };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

async function textOf(pdf: Buffer): Promise<{ text: string; pages: number }> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data: new Uint8Array(pdf), useSystemFonts: true, verbosity: 0 });
  const doc = await task.promise;
  let text = "";
  for (let n = 1; n <= doc.numPages; n++) text += (await (await doc.getPage(n)).getTextContent()).items.map((i) => ("str" in i ? i.str : "")).join(" ") + "\n";
  const pages = doc.numPages;
  await task.destroy();
  return { text, pages };
}

// ── Requests ─────────────────────────────────────────────────────────────────
async function request(method: string, path: string, opts: { body?: unknown; headers?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  let body: string | undefined;
  if (opts.body !== undefined) { body = JSON.stringify(opts.body); headers["content-type"] = "application/json"; }
  const res = await app.fetch(new Request(`http://localhost${path}`, { method, headers, body }));
  const bytes = Buffer.from(await res.arrayBuffer());
  let parsed: { data?: any; error?: { message: string } } | null = null;
  if ((res.headers.get("content-type") ?? "").includes("json")) parsed = JSON.parse(bytes.toString());
  return { status: res.status, data: parsed?.data, error: parsed?.error, bytes, headers: res.headers };
}
const cookies = new Map<string, string>();
async function as(email: string, method: string, path: string, body?: unknown) {
  if (!cookies.has(email)) {
    const login = await request("POST", "/api/auth/login", { body: { email, password: "Samvaad@123" } });
    assert.equal(login.status, 200, `login ${email}`);
    cookies.set(email, (login.headers.get("set-cookie") ?? "").split(";")[0]);
  }
  return request(method, path, { body, headers: { cookie: cookies.get(email)! } });
}
const portal = (path: string) => request("GET", path, { headers: { "x-portal-key": "test-portal-key-0123456789" } });

const ADMIN = "kevin.carter@samvaadhospital.in";
const TECH = "sunita.rao@samvaadhospital.in";
const DOCTOR = "sophia.adams@samvaadhospital.in";
const DESK = "deepak.nair@samvaadhospital.in";
const OTHER_HOSPITAL = "admin@sunrisehospital.in";
const LAB_CENTRE = "admin@pathcarediagnostics.in";

const users = (await usersRepo.listRows({ unpaged: true } as never)).rows as any[];
const user = (email: string) => users.find((u) => u.email === email)!;
const hospitalId = user(ADMIN).hospital_id as number;
const uid = (email: string) => user(email).id as number;

const patient = (await patientsRepo.create({ hospital_id: hospitalId, patient_code: "PA-TEXT-1", name: "Report Text Patient", age: 52, gender: "Male", phone: "9200022222", reason: "Check", doctor_id: user(DOCTOR).doctor_id, doctor: "Dr. Sophia Adams", status: "Completed", visit_date: "2026-12-01", visit_time: "10:00 AM" })) as any;
const base = { hospital_id: hospitalId, patient_id: patient.id, patient_name: patient.name, patient_age: 52, doctor_id: user(DOCTOR).doctor_id, doctor: "Dr. Sophia Adams", test_date: "2026-12-01", priority: "Routine", report_status: "Pending", status: "Pending", amount: 0, discount: 0, discount_type: "amount" };
const labTest = async () => (await labRepo.create({ ...base, order_number: "LAB-T", test_name: "Complete Blood Count", sample_status: "Collected", lab_center_id: null } as never)) as any;
const scan = (await radiologyRepo.create({ ...base, order_number: "RAD-T", test_name: "Chest X-Ray", scan_status: "Done", radiology_center_id: null } as never)) as any;
const cbc = await labTest();

const tests: { name: string; fn: () => Promise<void> }[] = [];
const test = (name: string, fn: () => Promise<void>) => tests.push({ name, fn });

const original = await typedPdf([["Haemoglobin", "9.4 g/dL", "13.0 - 17.0"], ["WBC count", "11,200 /µL", "4,000 - 11,000"], ["Platelets", "1.45 lakh", "1.5 - 4.5"]]);
const url = `/api/lab/${cbc.id}`;
const text = async (who: string, u = url) => (await as(who, "GET", `${u}/report-text`)).data;
const save = async (who: string, value: string, checked: boolean, u = url) => as(who, "PUT", `${u}/report-text`, { text: value, checked, version: (await text(TECH, u)).version });
const download = (record: string) => portal(`/api/portal/records/${record}/download?patientId=${patient.id}`);

test("only upload roles can get a Storage token", async () => {
  for (const who of [DOCTOR, DESK]) assert.equal((await as(who, "POST", "/api/firebase/token")).status, 403, who);
  // 503: allowed through, but this test server has no Firebase credentials.
  assert.equal((await as(TECH, "POST", "/api/firebase/token")).status, 503);
});

test("a report link must be the uploader's own file for this test, in this bucket", async () => {
  const other = await labTest();
  const bad = [
    stored(uid(ADMIN), "lab", cbc.id, original, "application/pdf", "someone-else.pdf"),
    stored(uid(TECH), "lab", other.id, original, "application/pdf", "other-test.pdf"),
    stored(uid(TECH), "radiology", cbc.id, original, "application/pdf", "other-kind.pdf"),
    stored(uid(TECH), "lab", cbc.id, original, "application/pdf", "other-bucket.pdf", "evil-bucket"),
    { fileName: "old-path.pdf", fileUrl: "https://firebasestorage.googleapis.com/v0/b/test-bucket/o/reports%2Flab%2F1%2Fx.pdf?alt=media" },
    { fileName: "web.pdf", fileUrl: "https://example.com/report.pdf" },
  ];
  for (const body of bad) assert.equal((await as(TECH, "POST", `${url}/report`, body)).status, 400, body.fileName);
  assert.equal((await labRepo.getRow(cbc.id) as any).report_file ?? null, null);
});

test("uploading reads a typed PDF into a draft, columns kept in line", async () => {
  const res = await as(TECH, "POST", `${url}/report`, stored(uid(TECH), "lab", cbc.id, original, "application/pdf", "cbc.pdf"));
  assert.equal(res.status, 200, JSON.stringify(res.error));
  const t = await text(TECH);
  assert.equal(t.state, "draft");
  assert.equal(t.method, "pdf");
  const lines = (t.text as string).split("\n").filter((l) => /Haemoglobin|WBC|Platelets/.test(l));
  assert.equal(lines.length, 3);
  assert.match(lines[0], /Haemoglobin {3,}9\.4 g\/dL {3,}13\.0 - 17\.0/);
  assert.equal(new Set(lines.map((l) => l.search(/\d/))).size, 1, "values start in one column");
});

test("a draft is for report handlers only, and cannot be printed", async () => {
  const doctor = await text(DOCTOR);
  assert.equal(doctor.state, "draft");
  assert.equal(doctor.text, "");
  assert.equal(doctor.note, "");
  assert.equal(doctor.canEdit, false);
  assert.equal((await as(DOCTOR, "GET", `${url}/report-file?as=text`)).status, 409);
  const file = await as(DOCTOR, "GET", `${url}/report-file?as=original`);
  assert.equal(file.status, 200);
  assert.ok(file.bytes.equals(original));
  assert.ok((await download(`lab-${cbc.id}`)).bytes.equals(original), "patient gets the original until checked");
});

test("only report handlers can edit or check, and never over a newer version", async () => {
  assert.equal((await save(DOCTOR, "Haemoglobin 14", true)).status, 403);
  assert.equal((await as(DOCTOR, "POST", `${url}/report-text`)).status, 403);
  assert.equal((await as(TECH, "PUT", `${url}/report-text`, { text: "stale", checked: true, version: 0 })).status, 409);
  assert.equal((await save(TECH, "   ", true)).status, 400);
});

test("checked text is shown to others and printed with the hospital, patient and checker", async () => {
  const corrected = `${(await text(TECH)).text}\nImpression: microcytic anaemia, count 4.2 x 10⁶/µL, ESR ≤ 15`;
  const res = await save(TECH, corrected, true);
  assert.equal(res.status, 200, JSON.stringify(res.error));
  const doctor = await text(DOCTOR);
  assert.equal(doctor.state, "checked");
  assert.equal(doctor.pdfReady, true);
  assert.match(doctor.text, /microcytic/);
  const pdf = await as(DOCTOR, "GET", `${url}/report-file?as=text`);
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers.get("content-type"), "application/pdf");
  // A PDF reader may give the micro sign back as the Greek letter that looks the same.
  const printed = (await textOf(pdf.bytes)).text.replaceAll("μ", "µ");
  for (const want of ["Samvaad", "Report Text Patient", "PA-TEXT-1", "Complete Blood Count", "9.4 g/dL", "10^6/µL", "ESR <= 15", `checked against the original by ${user(TECH).name}`]) assert.ok(printed.includes(want), want);
  assert.ok((await as(DOCTOR, "GET", `${url}/report-file?as=original`)).bytes.equals(original), "original untouched");
  const actions = ((await auditRepo.listRows({ unpaged: true } as never)).rows as any[]).map((a) => a.action);
  for (const a of ["read-report-text", "check-report-text", "download-report"]) assert.ok(actions.includes(a), a);
});

test("a patient then gets the typed copy followed by the original's pages", async () => {
  const list = (await portal(`/api/portal/records?patientId=${patient.id}&kind=lab`)).data;
  const row = (list.items ?? list).find((r: any) => r.id === `lab-${cbc.id}`);
  assert.equal(row.mimeType, "application/pdf");
  const res = await download(`lab-${cbc.id}`);
  assert.equal(res.status, 200);
  const joined = await textOf(res.bytes);
  assert.equal(joined.pages, 2);
  assert.match(joined.text, /Text checked against the original/);
  assert.match(joined.text, /HAEMATOLOGY/);
});

test("saving without checking takes it back to a draft", async () => {
  assert.equal((await save(ADMIN, "Haemoglobin 9.4", false)).status, 200);
  assert.equal((await text(DOCTOR)).state, "draft");
  assert.equal((await as(DOCTOR, "GET", `${url}/report-file?as=text`)).status, 409);
});

test("no other hospital, centre or unpermitted role reaches the report or its text", async () => {
  for (const who of [OTHER_HOSPITAL, LAB_CENTRE]) {
    for (const path of ["report", "report-text", "report-file?as=original", "report-file?as=text"]) assert.equal((await as(who, "GET", `${url}/${path}`)).status, 404, `${who} ${path}`);
  }
  assert.equal((await as(OTHER_HOSPITAL, "PUT", `${url}/report-text`, { text: "x", checked: true, version: 3 })).status, 404);
  assert.equal((await request("GET", `${url}/report-file`)).status, 401);
});

test("a new upload leaves the old text behind", async () => {
  assert.equal((await save(TECH, "Haemoglobin 9.4", true)).status, 200);
  const next = await typedPdf([["Haemoglobin", "12.1 g/dL", "13.0 - 17.0"]]);
  assert.equal((await as(TECH, "POST", `${url}/report`, stored(uid(TECH), "lab", cbc.id, next, "application/pdf", "cbc-repeat.pdf"))).status, 200);
  const t = await text(TECH);
  assert.equal(t.state, "draft");
  assert.match(t.text, /12\.1/);
  assert.equal((await reportTextsRepo.listRows({ unpaged: true, filters: [{ column: "test_id", op: "eq", value: cbc.id }, { column: "kind", op: "eq", value: "lab" }] } as never)).rows.length, 1);
});

test("scans and photos go to the AI reader; nothing half-read is kept", async () => {
  const t = await labTest();
  const u = `/api/lab/${t.id}`;
  const upload = async (data: Buffer, type: string, name: string) => assert.equal((await as(TECH, "POST", `${u}/report`, stored(uid(TECH), "lab", t.id, data, type, name))).status, 200);

  await upload(await scanPdf(), "application/pdf", "scan.pdf");
  let got = await text(TECH, u);
  assert.equal(got.state, "draft");
  assert.equal(got.text, "");
  assert.match(got.note, /isn't set up/);

  const seen: string[] = [];
  const usage = { prompt: 100, output: 20, audio: 0 };
  setReportAiReader(async (_data, mimeType) => { seen.push(mimeType); return { text: "Sodium 138 mmol/L", complete: false, usage }; });
  await upload(PNG, "image/png", "photo.png");
  got = await text(TECH, u);
  assert.equal(got.text, "");
  assert.match(got.note, /not be read in full/);

  setReportAiReader(async (_data, mimeType) => { seen.push(mimeType); return { text: "Sodium 138 mmol/L", complete: true, usage }; });
  assert.equal((await as(TECH, "POST", `${u}/report-text`)).data.method, "ai");
  got = await text(TECH, u);
  assert.equal(got.text, "Sodium 138 mmol/L");
  assert.match(got.note, /compare every value/);
  assert.deepEqual(seen, ["image/png", "image/png"]);

  // A failed second reading keeps what is there.
  setReportAiReader(async () => { throw new Error("down"); });
  assert.equal((await as(TECH, "POST", `${u}/report-text`)).data.text, "Sodium 138 mmol/L");
  setReportAiReader(null);

  assert.equal((await save(TECH, "Sodium 138 mmol/L", true, u)).status, 200);
  const joined = await textOf((await download(`lab-${t.id}`)).bytes);
  assert.equal(joined.pages, 2, "typed page, then the photo");
});

test("text the PDF can't print stays on screen but the original is what gets printed", async () => {
  const t = await labTest();
  const u = `/api/lab/${t.id}`;
  assert.equal((await as(TECH, "POST", `${u}/report`, stored(uid(TECH), "lab", t.id, original, "application/pdf", "hi.pdf"))).status, 200);
  const res = await save(TECH, "हीमोग्लोबिन 9.4", true, u);
  assert.equal(res.data.pdfReady, false);
  assert.ok(res.data.unprintable.length > 0);
  assert.equal((await as(DOCTOR, "GET", `${u}/report-file?as=text`)).status, 409);
  assert.ok((await download(`lab-${t.id}`)).bytes.equals(original));
});

test("radiology works the same way, and deleting a test removes its text", async () => {
  const u = `/api/radiology/${scan.id}`;
  const pdf = await typedPdf([["Findings", "Lungs clear", ""], ["Impression", "Normal study", ""]]);
  const up = await as(ADMIN, "POST", `${u}/report`, stored(uid(ADMIN), "radiology", scan.id, pdf, "application/pdf", "cxr.pdf"));
  assert.equal(up.status, 200, JSON.stringify(up.error));
  assert.match((await text(ADMIN, u)).text, /Lungs clear/);
  assert.equal((await save(ADMIN, "Findings: lungs clear.", true, u)).status, 200);
  assert.match((await textOf((await as(DOCTOR, "GET", `${u}/report-file?as=text`)).bytes)).text, /Radiology report: Chest X-Ray/);
  assert.equal((await as(OTHER_HOSPITAL, "GET", `${u}/report-text`)).status, 404);
  assert.equal((await as(ADMIN, "DELETE", u)).status, 204);
  assert.equal((await reportTextsRepo.listRows({ unpaged: true, filters: [{ column: "kind", op: "eq", value: "radiology" }] } as never)).rows.length, 0);
});

let failed = 0;
for (const t of tests) {
  try { await t.fn(); console.log(`  ok   ${t.name}`); }
  catch (err) { failed++; console.log(`  FAIL ${t.name}\n`, err); }
}
console.log(`\n${tests.length - failed}/${tests.length} passed`);
process.exit(failed ? 1 : 0);
