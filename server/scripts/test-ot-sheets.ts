/**
 * Tests for the OT sheets: opening them for an inpatient, what the system fills and ticks by itself, saving boxes with
 * who and when, signing and reopening, the consents made from the master in English / Hindi / Gujarati, permissions and
 * hospital isolation. In-process, in-memory database.
 *
 *   npm run test:ot-sheets
 */
import assert from "node:assert/strict";
import { prepareIpd } from "./lib/ipd-fixtures";

Object.assign(process.env, {
  DATABASE_DRIVER: process.env.DATABASE_DRIVER || "memory",
  SESSION_SECRET: "test-session-secret-0123456789abcdef",
  PORTAL_API_KEY: "test-portal-key-0123456789",
  LOG_LEVEL: process.env.TEST_LOG_LEVEL || "error",
});

const { createApp } = await import("@/app");
const { otFilesRepo } = await import("@/repositories");
const { CHECKLIST_SECTIONS, checkOf, valueOf, sheetLocked } = await import("@shared/types/ot-sheets");
const { app } = await createApp();

async function request(method: string, path: string, opts: { body?: unknown; headers?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  let body: string | undefined;
  if (opts.body !== undefined) { body = JSON.stringify(opts.body); headers["content-type"] = "application/json"; }
  const res = await app.fetch(new Request(`http://localhost${path}`, { method, headers, body }));
  const parsed = (await res.json().catch(() => null)) as { data?: any; error?: { code: string; message: string } } | null;
  return { status: res.status, data: parsed?.data, error: parsed?.error, headers: res.headers };
}
const cookies = new Map<string, string>();
async function as(email: string, method: string, path: string, body?: unknown) {
  if (!cookies.has(email)) {
    const login = await request("POST", "/api/auth/login", { body: { email, password: "Samvaad@123" } });
    assert.equal(login.status, 200, `login ${email}`);
    cookies.set(email, (login.headers.get("set-cookie") ?? "").split(";")[0]);
  }
  await prepareIpd(method, path, body);
  return request(method, path, { body, headers: { cookie: cookies.get(email)! } });
}
const ADMIN = "kevin.carter@samvaadhospital.in";
const DOCTOR = "sophia.adams@samvaadhospital.in";
const NURSE = "rekha.menon@samvaadhospital.in";
const BILLING = "kavitha.krishnan@samvaadhospital.in";

const tests: { name: string; fn: () => Promise<void> }[] = [];
const test = (name: string, fn: () => Promise<void>) => tests.push({ name, fn });

const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
let seq = 0;
/** A fresh patient, admitted. */
async function inpatient(over: Record<string, unknown> = {}) {
  const p = await as(ADMIN, "POST", "/api/patients", { name: `Theatre Patient ${++seq}`, gender: "Female", phone: `98${String(41000000 + seq * 13)}`, age: 40 });
  assert.equal(p.status, 201, JSON.stringify(p.error));
  const bed = (await as(ADMIN, "GET", "/api/beds?all=true&status=Available")).data[0];
  const a = await as(ADMIN, "POST", "/api/ipd", { patientId: p.data.id, patientName: p.data.name, bedId: bed.id, diagnosis: "Cholelithiasis", doctorId: 1, ...over });
  assert.equal(a.status, 201, JSON.stringify(a.error));
  return { patient: p.data, admission: a.data };
}
async function newFile(over: Record<string, unknown> = {}) {
  const stay = await inpatient();
  const r = await as(NURSE, "POST", "/api/ot/files", { admissionId: stay.admission.id, procedure: "Laparoscopic cholecystectomy", ...over });
  assert.equal(r.status, 201, JSON.stringify(r.error));
  return { ...stay, file: r.data };
}
const save = (who: string, id: number, entries: Record<string, unknown>) => as(who, "PATCH", `/api/ot/files/${id}`, { entries });
const read = async (id: number) => (await as(NURSE, "GET", `/api/ot/files/${id}`)).data;
const consent = async (fileId: number, template: string, language: string) => {
  const r = await as(NURSE, "POST", `/api/ot/files/${fileId}/consents`, { template, language, includeEnglish: false });
  assert.equal(r.status, 201, JSON.stringify(r.error));
  return r.data.consents[0];
};
const signOnPaper = async (consentId: number) => {
  const form = new FormData();
  form.set("name", "Family Member");
  form.set("relation", "Spouse");
  const res = await app.fetch(new Request(`http://localhost/api/consents/${consentId}/paper`, { method: "POST", headers: { cookie: cookies.get(NURSE)! }, body: form }));
  assert.equal(res.status, 200, await res.text());
};

test("the checklist has the eleven parts of the paper form, in three stages", async () => {
  assert.deepEqual(CHECKLIST_SECTIONS.map((s) => s.number), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.deepEqual(CHECKLIST_SECTIONS.map((s) => s.items.length), [5, 9, 7, 10, 5, 8, 7, 8, 8, 6, 10]);
  assert.deepEqual([...new Set(CHECKLIST_SECTIONS.map((s) => s.stage))], ["before", "during", "after"]);
});

test("sheets open for an inpatient with the patient, admission and doctor already filled and ticked", async () => {
  const { file, patient, admission } = await newFile();
  assert.match(file.fileNo, /^OTS-\d{4}$/);
  assert.deepEqual([file.patient.name, file.patient.uhid, file.patient.ipdNo, file.patient.age, file.patient.sex], [patient.name, patient.patientId, admission.admissionNo, 40, "Female"]);
  assert.deepEqual([file.header.diagnosis, file.header.procedure, file.header.caseType, file.header.surgeryDate, file.header.surgeonId], ["Cholelithiasis", "Laparoscopic cholecystectomy", "Elective", today, 1]);
  for (const id of ["adm1", "adm2", "adm3"]) assert.equal(checkOf(file, id).done, true, id);
  assert.equal(checkOf(file, "adm5").na, true, "the emergency item doesn't apply to an elective case");
  assert.equal(checkOf(file, "con5").done, false, "allergies not asked yet");
  assert.equal(checkOf(file, "con1").done, false);
  assert.equal(valueOf(file, "preop:diagnosis"), "Cholelithiasis");
  assert.equal(valueOf(file, "opnote:surgery"), "Laparoscopic cholecystectomy");
  assert.deepEqual(file.entries, {}, "nothing is stored until someone saves");
  // Safety confirmations are never ticked by the system.
  for (const s of CHECKLIST_SECTIONS.filter((x) => ["signIn", "timeOut", "signOut"].includes(x.id))) for (const i of s.items) assert.equal(checkOf(file, i.id).done, false, i.id);
});

test("allergies recorded on the admission and ward vitals fill in as they are entered", async () => {
  const { file, admission } = await newFile();
  assert.equal((await as(ADMIN, "PATCH", `/api/ipd/${admission.id}/stay`, { allergyStatus: "Has allergies", allergies: "Penicillin" })).status, 200);
  const v = await as(NURSE, "POST", "/api/ipd/nurse/vitals", { admissionId: admission.id, tempC: 37, pulse: 82, bpSystolic: 126, bpDiastolic: 84, spo2: 98, respRate: 17 });
  assert.equal(v.status, 201, JSON.stringify(v.error));
  const now = await read(file.id);
  assert.equal(now.patient.allergies, "Penicillin");
  assert.match(checkOf(now, "con5").remarks!, /Penicillin/);
  assert.deepEqual(["bp", "pulse", "spo2", "rr"].map((k) => valueOf(now, `preop:${k}`)), ["126/84", "82", "98", "17"]);
  assert.equal(valueOf(now, "checklist:toOtBp"), "126/84");
  assert.equal(checkOf(now, "tro1").done, true);
  assert.match(now.auto["preop:bp"].source, /Ward vitals/);
});

test("what is saved keeps who and when, overrides the automatic value, and null brings it back", async () => {
  const { file } = await newFile();
  const r = await save(NURSE, file.id, { "preop:diagnosis": "Acute cholecystitis", "checklist:adm1": { done: false, remarks: "wrist band missing" }, "checklist:pre5": { done: true } });
  assert.equal(r.status, 200, JSON.stringify(r.error));
  assert.equal(valueOf(r.data, "preop:diagnosis"), "Acute cholecystitis");
  assert.equal(checkOf(r.data, "adm1").done, false, "a person can un-tick what the system ticked");
  assert.equal(r.data.entries["checklist:pre5"].by, "Rekha Menon");
  assert.equal(r.data.entries["checklist:pre5"].role, "Head Nurse");
  assert.ok(Date.parse(r.data.entries["checklist:pre5"].at) > 0);
  const first = r.data.entries["checklist:pre5"].at;
  const again = await save(DOCTOR, file.id, { "checklist:pre5": { done: true } });
  assert.deepEqual([again.data.entries["checklist:pre5"].by, again.data.entries["checklist:pre5"].at], ["Rekha Menon", first], "saving the same value doesn't take it over");
  const back = await save(NURSE, file.id, { "preop:diagnosis": null, "checklist:adm1": null });
  assert.equal(valueOf(back.data, "preop:diagnosis"), "Cholelithiasis");
  assert.equal(checkOf(back.data, "adm1").done, true);
});

test("two people filling different boxes at once both keep their entries", async () => {
  const { file } = await newFile();
  await Promise.all([save(NURSE, file.id, { "checklist:otp1": { done: true } }), save(DOCTOR, file.id, { "checklist:otp2": { done: true } })]);
  const now = await read(file.id);
  assert.deepEqual([checkOf(now, "otp1").done, checkOf(now, "otp2").done], [true, true]);
});

test("every kind of box is checked", async () => {
  const { file } = await newFile();
  const bad: [string, unknown][] = [
    ["preop:nothing", "x"], ["checklist:zzz1", { done: true }], ["preop:anaesthesia", "Hypnosis"], ["preop:time", "25:00"], ["preop:date", "tomorrow"],
    ["anaesthesia:monitoring", ["ECG", "Crystal ball"]], ["anaesthesia:machineCheck", "yes"], ["checklist:adm1", { done: "yes" }],
    ["anaesthesia:chart", Array.from({ length: 25 }, () => ({}))], ["anaesthesia:chart", [{ event: "Lunch" }]], ["preop:bp", "x".repeat(301)],
  ];
  for (const [key, v] of bad) assert.equal((await save(NURSE, file.id, { [key]: v })).status, 422, key);
  const good = await save(NURSE, file.id, {
    "preop:anaesthesia": "GA", "preop:time": "08:15", "anaesthesia:monitoring": ["SpO₂", "ECG"], "anaesthesia:machineCheck": true,
    "anaesthesia:chart": [{ time: "09:00", sbp: "120", dbp: "80", hr: "76", event: "Incision", junk: "dropped" }],
  });
  assert.equal(good.status, 200, JSON.stringify(good.error));
  assert.deepEqual(valueOf(good.data, "anaesthesia:monitoring"), ["ECG", "SpO₂"]);
  assert.deepEqual(valueOf(good.data, "anaesthesia:chart"), [{ time: "09:00", sbp: "120", dbp: "80", hr: "76", event: "Incision" }]);
});

test("the consent master holds the two OT forms in English, Hindi and Gujarati, editable but not deletable", async () => {
  const list = (await as(ADMIN, "GET", "/api/consents/templates")).data as any[];
  for (const [key, role] of [["ot-surgery", "surgery"], ["ot-anaesthesia", "anaesthesia"]]) {
    const t = list.find((x) => x.key === key);
    assert.ok(t, key);
    assert.deepEqual([t.otRole, t.starter, t.builtIn, t.languages], [role, true, false, ["English", "Hindi", "Gujarati"]]);
    assert.equal((await as(ADMIN, "DELETE", `/api/consents/templates/${t.id}`)).status, 409);
  }
  assert.equal(list.filter((x) => x.key === "ot-surgery").length, 1);
  assert.equal(((await as(ADMIN, "GET", "/api/consents/templates")).data as any[]).length, list.length, "added once only");
});

test("a consent is worded from the master for this surgery, in the chosen language, and ticks the checklist once signed", async () => {
  const { file, patient } = await newFile({ anaesthetistId: 2, risks: "bleeding and bile leak" });
  const made = await consent(file.id, "ot-surgery", "Gujarati");
  assert.deepEqual([made.roles, made.status, made.language], [["surgery"], "Draft", "Gujarati"]);
  const doc = (await as(NURSE, "GET", `/api/consents/${made.id}/document`)).data;
  for (const l of ["English", "Hindi", "Gujarati"]) {
    const body = doc.texts[l].body as string;
    assert.ok(body.includes(patient.name) && body.includes("Laparoscopic cholecystectomy") && body.includes("bleeding and bile leak"), `${l} is worded for this case`);
    assert.ok(!body.includes("{{"), `${l} has no placeholder left`);
    assert.ok(!/Dr\. Dr|ડૉ\. Dr|डॉ\. Dr/.test(body), `${l} doesn't repeat Dr.`);
  }
  let now = await read(file.id);
  assert.equal(checkOf(now, "con1").done, false);
  assert.match(now.hints["checklist:con1"], /not signed yet/);
  await signOnPaper(made.id);
  now = await read(file.id);
  assert.equal(checkOf(now, "con1").done, true);
  assert.match(checkOf(now, "con1").remarks!, /Family Member.*Gujarati/);
  assert.equal(checkOf(now, "con2").done, false, "the anaesthesia consent is separate");
  assert.ok(now.completed.includes("consent-surgery"));

  const anaes = await consent(file.id, "ot-anaesthesia", "Hindi");
  await signOnPaper(anaes.id);
  assert.equal(checkOf(await read(file.id), "con2").done, true);
});

test("edits to the master's wording are used for the next consent, not for the ones already made", async () => {
  const t = ((await as(ADMIN, "GET", "/api/consents/templates")).data as any[]).find((x) => x.key === "ot-anaesthesia");
  const { file } = await newFile();
  const first = await consent(file.id, "ot-anaesthesia", "English");
  const edit = await as(ADMIN, "PATCH", `/api/consents/templates/${t.id}`, { bodies: { ...t.bodies, English: "Revised wording for {{surgery_name}} approved by this hospital's legal adviser." } });
  assert.equal(edit.status, 200, JSON.stringify(edit.error));
  assert.equal(edit.data.otRole, "anaesthesia");
  const second = await consent(file.id, "ot-anaesthesia", "English");
  const body = async (id: number) => (await as(NURSE, "GET", `/api/consents/${id}/document`)).data.texts.English.body as string;
  assert.match(await body(second.id), /^Revised wording for Laparoscopic cholecystectomy/);
  assert.match(await body(first.id), /^General anaesthesia involves/);
  await as(ADMIN, "PATCH", `/api/consents/templates/${t.id}`, { bodies: t.bodies });
});

test("a consent made for one surgery does not tick another one", async () => {
  const { file, admission } = await newFile();
  const made = await consent(file.id, "ot-surgery", "English");
  await signOnPaper(made.id);
  const other = (await as(NURSE, "POST", "/api/ot/files", { admissionId: admission.id, procedure: "Second surgery" })).data;
  assert.equal(checkOf(other, "con1").done, false);
  assert.equal(checkOf(await read(file.id), "con1").done, true);
});

test("signing closes a sheet and keeps what the system had filled; reopening needs a reason and is its signer's to do", async () => {
  const { file, admission } = await newFile();
  assert.equal((await as(DOCTOR, "POST", `/api/ot/files/${file.id}/sign`, { signoff: "preop" })).status, 409, "an empty sheet can't be signed");
  await save(DOCTOR, file.id, { "preop:examination": "Tender right upper quadrant" });
  assert.equal((await as(NURSE, "POST", `/api/ot/files/${file.id}/sign`, { signoff: "preop" })).status, 403, "only a doctor signs as surgeon");
  const signed = await as(DOCTOR, "POST", `/api/ot/files/${file.id}/sign`, { signoff: "preop" });
  assert.equal(signed.status, 200, JSON.stringify(signed.error));
  assert.equal(signed.data.signoffs.preop.by, "Dr. Sophia Adams");
  assert.equal(signed.data.entries["preop:diagnosis"].v, "Cholelithiasis");
  assert.equal(signed.data.entries["preop:diagnosis"].auto, true);
  assert.equal(checkOf(signed.data, "pre1").done, true, "the checklist ticks itself");
  assert.equal((await save(DOCTOR, file.id, { "preop:examination": "changed" })).status, 409);
  assert.equal((await save(NURSE, file.id, { "checklist:otp1": { done: true } })).status, 200, "other sheets stay open");
  // Case details already shown on a signed sheet stay; empty ones can still be filled.
  assert.equal((await as(NURSE, "PATCH", `/api/ot/files/${file.id}`, { procedure: "Something else" })).status, 409);
  assert.equal((await as(NURSE, "PATCH", `/api/ot/files/${file.id}`, { siteSide: "Right" })).status, 200);
  // The closed sheet no longer follows the admission.
  await as(ADMIN, "PATCH", `/api/ipd/${admission.id}`, { diagnosis: "Changed later" });
  assert.equal(valueOf(await read(file.id), "preop:diagnosis"), "Cholelithiasis");

  assert.equal((await as(NURSE, "POST", `/api/ot/files/${file.id}/reopen`, { signoff: "preop", reason: "typo" })).status, 403);
  assert.equal((await as(DOCTOR, "POST", `/api/ot/files/${file.id}/reopen`, { signoff: "preop" })).status, 422);
  const open = await as(DOCTOR, "POST", `/api/ot/files/${file.id}/reopen`, { signoff: "preop", reason: "Wrong side noted" });
  assert.equal(open.status, 200, JSON.stringify(open.error));
  assert.equal(open.data.signoffs.preop, undefined);
  assert.equal(open.data.entries["preop:diagnosis"], undefined, "automatic values go back to following the records");
  assert.equal(open.data.entries["preop:examination"].v, "Tender right upper quadrant");
});

test("the checklist closes when all four have signed, and the whole flow marks every sheet complete", async () => {
  const { file } = await newFile();
  const sign = async (who: string, signoff: string) => {
    const r = await as(who, "POST", `/api/ot/files/${file.id}/sign`, { signoff });
    assert.equal(r.status, 200, `${signoff}: ${JSON.stringify(r.error)}`);
    return r.data;
  };
  for (const key of ["ot-surgery", "ot-anaesthesia"]) await signOnPaper((await consent(file.id, key, "Gujarati")).id);
  await save(DOCTOR, file.id, { "preop:plan": "Surgery under GA", "anaesthesia:pac": "Yes", "opnote:details": "Uneventful.", "checklist:sou2": { done: true }, "checklist:sou3": { done: true }, "checklist:sou4": { done: true } });
  await sign(DOCTOR, "preop");
  await sign(DOCTOR, "anaesthesia");
  const afterDoctors = await sign(DOCTOR, "opnote");
  for (const id of ["fin1", "fin2", "fin4", "fin8"]) assert.equal(checkOf(afterDoctors, id).done, true, id);
  await sign(NURSE, "checklist:nurse");
  await sign(DOCTOR, "checklist:anaesthetist");
  await sign(DOCTOR, "checklist:surgeon");
  assert.equal(sheetLocked((await read(file.id)).signoffs, "checklist"), false);
  const done = await sign(NURSE, "checklist:incharge");
  assert.deepEqual(done.completed, ["checklist", "preop", "consent-surgery", "consent-anaesthesia", "anaesthesia", "opnote"]);
  assert.equal((await save(NURSE, file.id, { "checklist:otp1": { done: true } })).status, 409);
  assert.equal((await as(NURSE, "DELETE", `/api/ot/files/${file.id}`)).status, 409, "a filled record can't be removed");
});

test("an OT booking fills the case, its fitness ticks, and it gets one set of sheets", async () => {
  const { patient, admission } = await inpatient();
  const o = (await as(ADMIN, "GET", "/api/ot/options")).data;
  const b = await as(ADMIN, "POST", "/api/ot", {
    patientId: patient.id, patientName: patient.name, surgeryName: "Open appendectomy", caseType: "Emergency", roomId: o.rooms[0].id, surgeonId: o.doctors[0].id, anesthetistId: o.doctors[2].id,
    anaesthesiaType: "Spinal", scheduledDate: "2031-05-02", scheduledTime: "09:00", fitness: "Fit",
  });
  assert.equal(b.status, 201, JSON.stringify(b.error));
  const opts = (await as(NURSE, "GET", "/api/ot/files/options")).data;
  assert.ok(opts.admissions.some((a: any) => a.id === admission.id) && opts.bookings.some((x: any) => x.id === b.data.id));
  const f = await as(NURSE, "POST", "/api/ot/files", { admissionId: admission.id, bookingId: b.data.id });
  assert.equal(f.status, 201, JSON.stringify(f.error));
  assert.deepEqual([f.data.header.procedure, f.data.header.caseType, f.data.header.surgeryDate, f.data.header.otNo], ["Open appendectomy", "Emergency", "2031-05-02", o.rooms[0].name]);
  assert.equal(f.data.header.anaesthetistId, o.doctors[2].id);
  assert.equal(valueOf(f.data, "preop:anaesthesia"), "SA");
  assert.equal(checkOf(f.data, "pre3").done, true);
  assert.equal(checkOf(f.data, "adm5").na, undefined, "an emergency has to document its indication");
  assert.equal((await as(NURSE, "POST", "/api/ot/files", { admissionId: admission.id, bookingId: b.data.id })).status, 409);
  const stranger = await inpatient();
  assert.equal((await as(NURSE, "POST", "/api/ot/files", { admissionId: stranger.admission.id, bookingId: b.data.id })).status, 422);
});

test("an admission lists its own sheets; a blank set can be removed by whoever opened it", async () => {
  const { file, admission } = await newFile();
  const mine = (await as(NURSE, "GET", `/api/ot/files?admissionId=${admission.id}`)).data;
  assert.deepEqual(mine.map((f: any) => f.id), [file.id]);
  assert.ok((await as(NURSE, "GET", `/api/ot/files?q=${encodeURIComponent(file.patientName)}`)).data.some((f: any) => f.id === file.id));
  assert.equal((await as(DOCTOR, "DELETE", `/api/ot/files/${file.id}`)).status, 403);
  assert.equal((await as(NURSE, "DELETE", `/api/ot/files/${file.id}`)).status, 204);
  assert.equal((await as(NURSE, "GET", `/api/ot/files/${file.id}`)).status, 404);
});

test("who may see and fill the sheets", async () => {
  const { file } = await newFile();
  assert.equal((await request("GET", "/api/ot/files")).status, 401);
  assert.equal((await as(BILLING, "GET", "/api/ot/files")).status, 403);
  assert.equal((await as(BILLING, "GET", `/api/ot/files/${file.id}`)).status, 403);
  assert.equal((await save(BILLING, file.id, { "checklist:adm1": { done: true } })).status, 403);
  assert.equal((await as(DOCTOR, "GET", `/api/ot/files/${file.id}`)).status, 200);
});

test("another hospital's sheets don't exist to this one", async () => {
  const { file } = await newFile();
  await otFilesRepo.update(file.id, { hospital_id: 999 });
  assert.equal((await as(NURSE, "GET", `/api/ot/files/${file.id}`)).status, 404);
  assert.equal((await save(NURSE, file.id, { "checklist:adm1": { done: true } })).status, 404);
  assert.equal(((await as(NURSE, "GET", "/api/ot/files")).data as any[]).some((f) => f.id === file.id), false);
});

let failed = 0;
for (const t of tests) {
  try { await t.fn(); console.log(`  ✓ ${t.name}`); }
  catch (e) { failed++; console.error(`  ✗ ${t.name}\n`, e); }
}
console.log(`\n${tests.length - failed}/${tests.length} passed`);
process.exit(failed ? 1 : 0);
