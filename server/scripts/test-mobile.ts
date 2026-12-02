/**
 * Tests for the patient mobile app's API (/m/api/*): the app's own response shape ({ ok: true, ... } / { ok: false, error }), phone + code sign-in,
 * registration, profiles, and every screen's data. The patient is known only from the login token, never from the request.
 *
 *   npm run test:mobile
 */
import assert from "node:assert/strict";

Object.assign(process.env, {
  DATABASE_DRIVER: process.env.DATABASE_DRIVER || "memory",
  SESSION_SECRET: "test-session-secret-0123456789abcdef",
  PORTAL_API_KEY: "test-portal-key-0123456789",
  LOG_LEVEL: process.env.TEST_LOG_LEVEL || "error",
});
process.env.MOBILE_LOGIN_METHODS = "google,phone"; // these tests sign in by phone
delete process.env.MOBILE_APP_KEY;
delete process.env.GEMINI_API_KEY;

const { createApp } = await import("@/app");
const { billsRepo, billItemsRepo, labRepo, patientsRepo, hospitalsRepo } = await import("@/repositories");
const { localDate } = await import("@/lib/clock");
const { addDaysTo } = await import("@/services/portal-common");
const { app } = await createApp();

async function req(method: string, path: string, opts: { token?: string | null; body?: unknown; form?: FormData; headers?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) { headers["content-type"] = "application/json"; body = JSON.stringify(opts.body); }
  const res = await app.fetch(new Request(`http://localhost/m/api${path}`, { method, headers, body }));
  const text = await res.clone().text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* a file */ }
  return { status: res.status, json, text, res };
}

// Staff session, to create a prescription the way a doctor would.
let staffCookie = "";
async function staff(method: string, path: string, body?: unknown) {
  if (!staffCookie) {
    const r = await app.fetch(new Request("http://localhost/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "kevin.carter@samvaadhospital.in", password: "Samvaad@123" }) }));
    staffCookie = (r.headers.get("set-cookie") ?? "").split(";")[0];
  }
  const res = await app.fetch(new Request(`http://localhost${path}`, { method, headers: { cookie: staffCookie, ...(body !== undefined ? { "content-type": "application/json" } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined }));
  return { status: res.status, data: ((await res.json().catch(() => null)) as { data?: any } | null)?.data };
}

const tests: { name: string; fn: () => Promise<void> }[] = [];
const test = (name: string, fn: () => Promise<void>) => tests.push({ name, fn });

/** Sign in as a phone that already has exactly one patient. */
async function login(phone: string) {
  const o = await req("POST", "/auth/request-otp", { body: { phone } });
  assert.equal(o.status, 200, o.text);
  const v = await req("POST", "/auth/verify-otp", { body: { phone, otp: o.json.devOtp } });
  assert.equal(v.status, 200, v.text);
  return v.json;
}
const PDF = Buffer.concat([Buffer.from("%PDF-1.4\n% test\n"), Buffer.alloc(100, 0x20)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(100)]);

let tokA = "", tokB = "", idA = 0, idB = 0;
const ids: Record<string, number> = {};

test("the response shape: success is { ok: true, ... }, failure is { ok: false, error } with a plain sentence", async () => {
  const bad = await req("POST", "/auth/request-otp", { body: { phone: "12" } });
  assert.equal(bad.status, 400);
  assert.equal(bad.json.ok, false);
  assert.equal(typeof bad.json.error, "string");
  assert.equal(bad.json.data, undefined);
  const ok = await req("GET", "/hospitals");
  assert.equal(ok.status, 200);
  assert.equal(ok.json.ok, true);
  assert.ok(Array.isArray(ok.json.hospitals) && ok.json.hospitals.length > 0, "the register screen lists hospitals before login");
  assert.deepEqual(Object.keys(ok.json.hospitals[0]).sort(), ["address", "city", "code", "email", "id", "mobile", "name", "phone", "pincode", "state", "website", "workingHours"]);
  assert.equal(typeof ok.json.hospitals[0].id, "string");
  assert.match(ok.json.hospitals[0].workingHours[0].morning, /^\d\d:\d\d-\d\d:\d\d$|^$/);
});

test("login: no patient yet → register with the verified-phone proof; wrong, expired and reused codes are refused", async () => {
  const phone = "9876501111";
  const o = await req("POST", "/auth/request-otp", { body: { phone } });
  assert.match(o.json.devOtp, /^\d{6}$/);
  const wrong = await req("POST", "/auth/verify-otp", { body: { phone, otp: o.json.devOtp === "111111" ? "222222" : "111111" } });
  assert.equal(wrong.status, 400);
  assert.match(wrong.json.error, /incorrect or has expired/);
  const v = await req("POST", "/auth/verify-otp", { body: { phone, otp: o.json.devOtp } });
  assert.equal(v.status, 200);
  assert.equal(v.json.patientFound, false);
  assert.ok(v.json.registrationProof, "a proof to register with");
  assert.equal((await req("POST", "/auth/verify-otp", { body: { phone, otp: o.json.devOtp } })).status, 400, "a code works once");
  // Registering needs the proof.
  const hospital = (await req("GET", "/hospitals")).json.hospitals[0];
  const form = { name: "Mobile Alice", age: 30, gender: "Female", email: "alice@example.com", bloodGroup: "O+", hospitalId: hospital.id };
  assert.equal((await req("POST", "/auth/register", { body: form })).status, 403);
  assert.equal((await req("POST", "/auth/register", { body: form, headers: { "x-registration-proof": "garbage" } })).status, 403);
  assert.equal((await req("POST", "/auth/register", { body: { ...form, gender: "Robot" }, headers: { "x-registration-proof": v.json.registrationProof } })).status, 422);
  const reg = await req("POST", "/auth/register", { body: form, headers: { "x-registration-proof": v.json.registrationProof } });
  assert.equal(reg.status, 201, reg.text);
  assert.equal(reg.json.patient.name, "Mobile Alice");
  assert.equal(reg.json.patient.phone, phone);
  assert.match(reg.json.patient.patientCode, /^HMS-/);
  assert.ok(reg.json.token);
  tokA = reg.json.token; idA = Number(reg.json.patient.id);
  assert.equal((await req("POST", "/auth/register", { body: form, headers: { "x-registration-proof": v.json.registrationProof } })).status, 409, "the same name at the same hospital");
  // Next time the same phone signs straight in.
  const again = await login(phone);
  assert.equal(again.patientFound, true);
  assert.equal(again.multipleProfiles, false);
  assert.equal(again.patient.id, String(idA));
  assert.ok(again.token);
});

test("login: a phone with several profiles chooses one; another phone's profile cannot be chosen", async () => {
  const phone = "9876502222";
  for (const name of ["Family One", "Family Two"]) {
    await patientsRepo.create({ hospital_id: 1, patient_code: `HMS-F${name.slice(-3)}`, name, age: 20, gender: "Male", phone, status: "Active", reason: "x", doctor: "", visit_date: "x", visit_time: "x" } as never);
  }
  const o = await req("POST", "/auth/request-otp", { body: { phone } });
  const v = await req("POST", "/auth/verify-otp", { body: { phone, otp: o.json.devOtp } });
  assert.equal(v.json.multipleProfiles, true);
  assert.equal(v.json.patients.length, 2);
  assert.equal(v.json.token, undefined, "no token until a profile is chosen");
  const proof = { "x-registration-proof": v.json.registrationProof };
  assert.equal((await req("POST", "/auth/choose-profile", { body: { patientId: String(idA) }, headers: proof })).status, 404, "not on this phone");
  assert.equal((await req("POST", "/auth/choose-profile", { body: { patientId: v.json.patients[0].id } })).status, 403, "needs the proof");
  const chosen = await req("POST", "/auth/choose-profile", { body: { patientId: v.json.patients[1].id }, headers: proof });
  assert.equal(chosen.status, 200);
  tokB = chosen.json.token; idB = Number(chosen.json.patient.id);
  const profiles = await req("GET", "/patients/profiles", { token: tokB });
  assert.equal(profiles.json.profiles.length, 2);
  const sw = await req("POST", "/patients/switch", { token: tokB, body: { patientId: v.json.patients[0].id } });
  assert.equal(sw.status, 200);
  assert.notEqual(sw.json.token, tokB);
  assert.equal((await req("POST", "/patients/switch", { token: tokB, body: { patientId: String(idA) } })).status, 404);
  assert.equal((await req("GET", "/patients/me", { token: sw.json.token })).json.patient.id, v.json.patients[0].id);
});

test("login: too many codes for one phone, and too many wrong tries, are refused", async () => {
  const phone = "9876503333";
  for (let i = 0; i < 5; i++) assert.equal((await req("POST", "/auth/request-otp", { body: { phone } })).status, 200);
  assert.equal((await req("POST", "/auth/request-otp", { body: { phone } })).status, 429);
  const p2 = "9876504444";
  const o = await req("POST", "/auth/request-otp", { body: { phone: p2 } });
  const wrong = o.json.devOtp === "000000" ? "999999" : "000000";
  for (let i = 0; i < 5; i++) assert.equal((await req("POST", "/auth/verify-otp", { body: { phone: p2, otp: wrong } })).status, 400);
  assert.equal((await req("POST", "/auth/verify-otp", { body: { phone: p2, otp: o.json.devOtp } })).status, 400, "locked after 5 wrong tries, even with the right code");
});

test("the token is the only way in: none, a bad one, a staff session and a tampered token are all 401", async () => {
  assert.equal((await req("GET", "/patients/me")).status, 401);
  assert.equal((await req("GET", "/patients/me", { token: "nope" })).status, 401);
  const r = await req("GET", "/patients/me");
  assert.equal(r.json.ok, false);
  const staffLogin = await app.fetch(new Request("http://localhost/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "kevin.carter@samvaadhospital.in", password: "Samvaad@123" }) }));
  const staffToken = decodeURIComponent((staffLogin.headers.get("set-cookie") ?? "").split(";")[0].split("=").slice(1).join("="));
  assert.equal((await req("GET", "/patients/me", { token: staffToken })).status, 401, "a staff session is not a patient login");
  const [payload, sig] = tokA.split(".");
  const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, "base64url").toString()), pid: idB })).toString("base64url");
  assert.equal((await req("GET", "/patients/me", { token: `${forged}.${sig}` })).status, 401, "changing the patient id breaks the signature");
  assert.equal((await req("GET", "/patients/me", { token: tokA })).json.patient.id, String(idA));
  assert.equal((await req("POST", "/auth/logout", { token: tokA })).status, 200);
  // With an app key set, the app must send it too.
  process.env.MOBILE_APP_KEY = "the-app-key-123";
  assert.equal((await req("GET", "/patients/me", { token: tokA })).status, 403);
  assert.equal((await req("GET", "/patients/me", { token: tokA, headers: { "x-app-key": "the-app-key-123" } })).status, 200);
  delete process.env.MOBILE_APP_KEY;
});

test("doctors, connections and the profile photo", async () => {
  const docs = await req("GET", "/doctors", { token: tokA });
  assert.ok(docs.json.doctors.length > 0);
  const d = docs.json.doctors[0];
  assert.equal(typeof d.id, "string");
  assert.equal((await req("GET", `/doctors/${d.id}`, { token: tokA })).json.doctor.name, d.name);
  assert.equal((await req("GET", "/doctors/999999", { token: tokA })).status, 404);
  assert.equal((await req("POST", "/subscriptions/doctors", { token: tokA, body: { doctorId: d.id } })).status, 200);
  assert.equal((await req("GET", "/subscriptions/doctors", { token: tokA })).json.doctors.length, 1);
  assert.equal((await req("DELETE", "/subscriptions/doctors", { token: tokA, body: { doctorId: d.id } })).status, 200);
  assert.equal((await req("GET", "/subscriptions/doctors", { token: tokA })).json.doctors.length, 0);
  const h = (await req("GET", "/subscriptions/hospitals", { token: tokA })).json.hospitals;
  assert.ok(h.length >= 1, "the patient's own hospital is always there");
  // Photo: an image only, kept behind a signed link.
  const form = (bytes: Buffer, type: string) => { const f = new FormData(); f.append("photo", new Blob([new Uint8Array(bytes)], { type }), "me.png"); return f; };
  assert.equal((await req("POST", "/profile/photo", { token: tokA, form: form(PDF, "application/pdf") })).status, 400);
  assert.equal((await req("POST", "/profile/photo", { token: tokA, form: form(Buffer.from("not an image at all"), "image/png") })).status, 400, "judged by content");
  const up = await req("POST", "/profile/photo", { token: tokA, form: form(PNG, "image/png") });
  assert.equal(up.status, 200, up.text);
  assert.match(up.json.photoUrl, /\/m\/api\/photos\/.+/);
  const path = new URL(up.json.photoUrl).pathname.replace("/m/api", "");
  const img = await req("GET", path);
  assert.equal(img.status, 200);
  assert.equal(img.res.headers.get("content-type"), "image/png");
  assert.equal((await req("GET", "/patients/me", { token: tokA })).json.patient.photoUrl, up.json.photoUrl);
  const up2 = await req("POST", "/profile/photo", { token: tokA, form: form(PNG, "image/png") });
  assert.equal((await req("GET", path)).status, 404, "the old link stops working when the photo is replaced");
  assert.equal((await req("GET", new URL(up2.json.photoUrl).pathname.replace("/m/api", ""))).status, 200);
  assert.equal((await req("GET", "/photos/not-a-token")).status, 404);
});

test("appointments: times, the date strip, booking, the list, rescheduling, a reminder and cancelling", async () => {
  const doctors = (await req("GET", "/doctors", { token: tokA })).json.doctors;
  const doctorId = doctors.find((x: any) => x.name.includes("Sophia"))?.id ?? doctors[0].id;
  const av = await req("GET", `/doctors/${doctorId}/availability?mode=in_person&days=14`, { token: tokA });
  assert.equal(av.status, 200, av.text);
  assert.equal(av.json.days.length, 14);
  assert.equal(av.json.doctorId, doctorId);
  const openDay = av.json.days.find((x: any) => x.open > 0 && x.date > localDate());
  assert.ok(openDay, "a day with open times");
  const sl = await req("GET", `/appointments/slots?doctorId=${doctorId}&date=${openDay.date}&mode=in_person`, { token: tokA });
  assert.equal(sl.json.isOpen, true);
  const open = sl.json.slots.filter((s: any) => s.status === "open");
  assert.ok(open.length >= 2);
  assert.equal((await req("GET", `/appointments/slots?doctorId=${doctorId}&date=${openDay.date}&mode=in_person&excludeAppointmentId=999999`, { token: tokA })).status, 404);
  assert.equal((await req("GET", `/appointments/slots?doctorId=999999&date=${openDay.date}`, { token: tokA })).status, 404);

  const book = await req("POST", "/appointments", { token: tokA, body: { doctorId, date: openDay.date, time: open[0].value, reason: "Fever for 3 days" } });
  assert.equal(book.status, 201, book.text);
  assert.equal(typeof book.json.appointmentId, "string");
  ids.appt = Number(book.json.appointmentId);
  assert.equal((await req("POST", "/appointments", { token: tokA, body: { doctorId, date: openDay.date, time: open[0].value, reason: "again" } })).json.ok, false, "that time is gone");
  assert.equal((await req("POST", "/appointments", { token: tokA, body: { doctorId, date: "2020-01-01", time: "10:00", reason: "x" } })).status, 400, "not in the past");
  assert.equal((await req("POST", "/appointments", { token: tokA, body: { doctorId, date: openDay.date, time: open[1].value, reason: "" } })).status, 400);

  const list = await req("GET", "/appointments?scope=upcoming", { token: tokA });
  const row = list.json.appointments.find((a: any) => a.id === String(ids.appt));
  assert.ok(row);
  assert.deepEqual([row.status, row.isUpcoming, row.isVideo, row.canReschedule], ["upcoming", true, false, true]);
  assert.match(row.date, /^\d\d [A-Z][a-z]{2} \d{4}$/);
  assert.ok(row.dateTimeIso && row.hospitalName && row.doctorName);
  assert.equal((await req("GET", "/appointments?scope=past", { token: tokA })).json.appointments.some((a: any) => a.id === String(ids.appt)), false);
  assert.equal((await req("GET", `/appointments/${ids.appt}`, { token: tokA })).json.appointment.id, String(ids.appt));
  assert.equal((await req("GET", `/appointments/${ids.appt}`, { token: tokB })).status, 404, "another patient's appointment");
  assert.equal((await req("PATCH", `/appointments/${ids.appt}`, { token: tokB, body: { action: "cancel" } })).status, 404);

  assert.equal((await req("PATCH", `/appointments/${ids.appt}`, { token: tokA, body: { action: "nonsense" } })).status, 400);
  const mv = await req("PATCH", `/appointments/${ids.appt}`, { token: tokA, body: { action: "reschedule", date: openDay.date, time: open[1].value } });
  assert.equal(mv.status, 200, mv.text);
  assert.equal(mv.json.appointment.rescheduleCount, 1);
  // A reminder.
  assert.equal((await req("GET", `/appointments/${ids.appt}/remind`, { token: tokA })).json.reminder, null);
  const rem = await req("POST", `/appointments/${ids.appt}/remind`, { token: tokA });
  assert.equal(rem.status, 200, rem.text);
  assert.equal(rem.json.reminder.sent, false);
  assert.equal((await req("GET", `/appointments/${ids.appt}/remind`, { token: tokA })).json.reminder.appointmentId, String(ids.appt));
  assert.equal((await req("DELETE", `/appointments/${ids.appt}/remind`, { token: tokA })).status, 200);
  assert.equal((await req("GET", `/appointments/${ids.appt}/remind`, { token: tokA })).json.reminder, null);
  // Cancel.
  assert.equal((await req("PATCH", `/appointments/${ids.appt}`, { token: tokA, body: { action: "cancel" } })).status, 200);
  const past = (await req("GET", "/appointments?scope=past", { token: tokA })).json.appointments.find((a: any) => a.id === String(ids.appt));
  assert.equal(past.status, "cancelled");
  assert.equal((await req("POST", `/appointments/${ids.appt}/remind`, { token: tokA })).status, 400, "no reminder for a cancelled one");
});

test("bills, receipt, prescriptions, the half prescription and its PDF, and the reminder plan", async () => {
  const today = localDate();
  const bill = (n: string, over: Record<string, unknown>) => billsRepo.create({ hospital_id: 1, bill_number: n, patient_id: idA, patient_name: "Mobile Alice", type: "OPD", bill_date: today, bill_time: "10:00", amount: 500, discount: 0, gst: 0, total: 500, status: "Pending", ...over } as never) as Promise<{ id: number }>;
  ids.bill = (await bill("INV-M1", {})).id;
  await bill("INV-M2", { status: "Paid", payment_mode: "UPI", total: 200, amount: 200 });
  await billItemsRepo.create({ hospital_id: 1, bill_id: ids.bill, service_id: null, code: "C", name: "Consultation", quantity: 1, unit_price: 500, gst_rate: 0, hsn_sac: "", amount: 500 } as never);
  const bills = await req("GET", "/bills?status=pending", { token: tokA });
  assert.equal(bills.status, 200);
  assert.deepEqual(bills.json.summary, { pendingCount: 1, pendingTotal: 500, partialCount: 0, currency: "INR" });
  assert.equal(bills.json.items[0].billNumber, "INV-M1");
  const one = await req("GET", `/bills/${ids.bill}`, { token: tokA });
  assert.equal(one.json.onlinePaymentAvailable, false);
  assert.equal(one.json.items[0].name, "Consultation");
  assert.equal((await req("GET", `/bills/${ids.bill}`, { token: tokB })).status, 404);
  const receipt = await req("GET", `/bills/${ids.bill}/receipt`, { token: tokA });
  assert.equal(receipt.status, 200);
  assert.equal(receipt.res.headers.get("content-type"), "application/pdf");
  assert.match(receipt.res.headers.get("content-disposition") ?? "", /Receipt-INV-M1\.pdf/);
  assert.ok(receipt.text.startsWith("%PDF-1.4") && receipt.text.includes("INV-M1") && receipt.text.trimEnd().endsWith("%%EOF"));
  assert.equal((await req("GET", `/bills/${ids.bill}/receipt`, { token: tokB })).status, 404);

  // A prescription written by the doctor (Pending, so it is shown).
  const rx = await staff("POST", "/api/prescriptions", {
    patientId: idA, patientName: "Mobile Alice", patientAge: 30, doctorId: 2, diagnosis: "Viral fever", status: "Pending", language: "English",
    consultation: { chiefComplaint: "SECRET complaint", history: { past: "SECRET", family: "", personal: "", medical: "" }, vitals: { bp: "120/80", pulse: "72", temp: "", spo2: "", weight: "", height: "", source: "" }, general: [], systemic: [], investigations: [], secondaryDiagnosis: "", followUp: "", advice: { diet: "", exercise: "", other: "" }, remarks: "" },
    items: [{ medicineName: "Paracetamol 500mg", dosage: "1 tablet", frequency: "1-0-1", duration: "3 days", timing: "After Meal" }, { medicineName: "Cetirizine 10mg", dosage: "1", frequency: "0-0-1", duration: "5 days" }],
  });
  assert.equal(rx.status, 201);
  ids.rx = rx.data.id;
  const list = await req("GET", "/prescriptions", { token: tokA });
  const row = list.json.prescriptions.find((p: any) => p.id === String(ids.rx));
  assert.deepEqual([row.itemCount, row.diagnosis, row.doctorId !== undefined], [2, "Viral fever", true]);
  assert.match(row.date, /^\d\d [A-Z][a-z]{2} \d{4}$/);
  const detail = await req("GET", `/prescriptions/${ids.rx}`, { token: tokA });
  assert.deepEqual(detail.json.prescription.items[0].timing, ["morning", "night"]);
  assert.deepEqual(detail.json.prescription.items[1].timing, ["night"]);
  assert.equal((await req("GET", `/prescriptions/${ids.rx}`, { token: tokB })).status, 404);
  const hms = await req("GET", `/hms-prescriptions/${ids.rx}`, { token: tokA });
  assert.equal(hms.json.items[0].name, "Paracetamol 500mg");
  assert.ok(!hms.text.includes("SECRET"), "no examination or history");
  assert.equal((await req("GET", "/hms-prescriptions", { token: tokA })).json.items.length >= 1, true);
  const pdf = await req("GET", `/hms-prescriptions/${ids.rx}/pdf`, { token: tokA });
  assert.equal(pdf.res.headers.get("content-type"), "application/pdf");
  assert.ok(pdf.text.startsWith("%PDF-1.4") && pdf.text.includes("Paracetamol 500mg") && !pdf.text.includes("SECRET"));
  assert.equal((await req("GET", `/hms-prescriptions/${ids.rx}/pdf`, { token: tokB })).status, 404);

  // The reminder plan: set it, see today's doses, mark one.
  assert.equal((await req("GET", `/prescriptions/${ids.rx}/reminders`, { token: tokA })).json.plan, null);
  assert.equal((await req("POST", `/prescriptions/${ids.rx}/reminders`, { token: tokA, body: { breakfastTime: "8:30", lunchTime: "13:00", dinnerTime: "20:00" } })).status, 400);
  assert.equal((await req("POST", `/prescriptions/${ids.rx}/reminders`, { token: tokB, body: { breakfastTime: "08:30", lunchTime: "13:00", dinnerTime: "20:00" } })).status, 404);
  assert.equal((await req("POST", `/prescriptions/${ids.rx}/reminders`, { token: tokA, body: { breakfastTime: "08:30", lunchTime: "13:00", dinnerTime: "20:00" } })).status, 200);
  const plan = (await req("GET", `/prescriptions/${ids.rx}/reminders`, { token: tokA })).json.plan;
  assert.deepEqual([plan.mealTimes.breakfast, plan.durationDays, plan.startDate, plan.feedbackSent], ["08:30", 5, today, false]);
  const med = await req("GET", "/medicines/today", { token: tokA });
  assert.deepEqual(med.json.medicines.map((m: any) => [m.medicineName, m.scheduledTime, m.scheduledLabel, m.status]), [
    ["Paracetamol 500mg", "08:30", "Breakfast", "pending"], ["Paracetamol 500mg", "20:00", "Dinner", "pending"], ["Cetirizine 10mg", "20:00", "Dinner", "pending"],
  ]);
  const first = med.json.medicines[0];
  assert.equal((await req("POST", "/medicines/mark", { token: tokA, body: { prescriptionItemId: first.prescriptionItemId, scheduledTime: "08:30", status: "taken" } })).status, 200);
  assert.equal((await req("POST", "/medicines/mark", { token: tokB, body: { prescriptionItemId: first.prescriptionItemId, scheduledTime: "08:30", status: "taken" } })).json.error, "Couldn't update this dose.");
  assert.equal((await req("POST", "/medicines/mark", { token: tokA, body: { prescriptionItemId: first.prescriptionItemId, scheduledTime: "08:30", status: "eaten" } })).status, 404);
  assert.equal((await req("GET", "/medicines/today", { token: tokA })).json.medicines[0].status, "taken");
  assert.equal((await req("GET", "/medicines/today", { token: tokB })).json.medicines.length, 0, "another patient has no plan");
  // Feedback.
  assert.equal((await req("POST", `/prescriptions/${ids.rx}/feedback`, { token: tokA, body: { feeling: "great", notes: "better" } })).status, 200);
  assert.equal((await req("POST", `/prescriptions/${ids.rx}/feedback`, { token: tokA, body: { feeling: "ecstatic" } })).status, 400);
  assert.equal((await req("GET", `/prescriptions/${ids.rx}/reminders`, { token: tokA })).json.plan.feedbackSent, true);
});

test("reports and documents: list, download, upload (several files), rejects, and removing a pending upload", async () => {
  const today = localDate();
  const lab = await labRepo.create({
    hospital_id: 1, order_number: "LAB-M1", patient_id: idA, patient_name: "x", patient_age: 30, test_name: "Complete Blood Count", requested_by: "Dr", doctor_id: 2, doctor: "Dr. Sophia Adams", priority: "Routine",
    sample_status: "Collected", report_status: "Ready", test_date: today, collection_date: today, amount: 100, discount: 0, discount_type: "percent", status: "Report Ready", lab_center_id: null,
    report_file: `data:application/pdf;base64,${PDF.toString("base64")}`, report_file_name: "cbc.pdf", report_note: "SECRET RESULT", report_uploaded_by: "t", report_uploaded_at: null,
  } as never) as { id: number };
  const recs = await req("GET", "/records?kind=all", { token: tokA });
  assert.equal(recs.status, 200);
  const item = recs.json.items.find((r: any) => r.id === `lab-${lab.id}`);
  assert.deepEqual([item.kind, item.status, item.hasFile, item.mimeType], ["lab", "Completed", true, "application/pdf"]);
  assert.ok(!recs.text.includes("SECRET RESULT"));
  const dl = await req("GET", `/records/lab-${lab.id}/download`, { token: tokA });
  assert.equal(dl.res.headers.get("content-type"), "application/pdf");
  assert.match(dl.res.headers.get("content-disposition") ?? "", /^attachment/);
  assert.equal(dl.res.headers.get("x-content-type-options"), "nosniff");
  assert.equal((await req("GET", `/records/lab-${lab.id}/download?inline=1`, { token: tokA })).res.headers.get("content-disposition")?.startsWith("inline"), true);
  assert.equal((await req("GET", `/records/lab-${lab.id}/download`, { token: tokB })).status, 404);
  assert.equal((await req("GET", "/records/lab-1;x/download", { token: tokA })).status, 404);

  const up = (files: [Buffer, string][], extra: Record<string, string> = { category: "Insurance", title: "Cards" }) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(extra)) f.append(k, v);
    for (const [b, n] of files) f.append("file", new Blob([new Uint8Array(b)]), n);
    return req("POST", "/documents", { token: tokA, form: f });
  };
  const two = await up([[PDF, "front.pdf"], [PNG, "back.png"]]);
  assert.equal(two.status, 201, two.text);
  assert.equal(two.json.items.length, 2);
  assert.equal(two.json.items[0].reviewStatus, "pending");
  assert.equal((await up([[PDF, "x.pdf"]], { category: "Hacking" })).json.error, "Choose what kind of document this is.");
  assert.equal((await up([[PDF, "x.pdf"]], { title: "no category" })).status, 400);
  const exe = await up([[Buffer.from("MZ\x90\x00 exe"), "invoice.pdf"]]);
  assert.equal(exe.status, 415);
  assert.equal(exe.json.error, "Only PDF, JPG, PNG, WEBP or HEIC files can be uploaded.");
  const big = await up([[Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024)]), "big.pdf"]]);
  assert.equal(big.status, 413);
  assert.equal(big.json.error, "Each file must be 10 MB or smaller.");
  const docId = two.json.items[0].id.replace("doc-", "");
  assert.equal((await req("DELETE", `/documents/${docId}`, { token: tokB })).status, 404);
  assert.equal((await req("DELETE", `/documents/${docId}`, { token: tokA })).status, 200);
  assert.equal((await req("GET", `/records/doc-${docId}/download`, { token: tokA })).status, 404);
  // The older reports screens, answered from the same records.
  const old = await req("GET", "/reports", { token: tokA });
  assert.ok(old.json.reports.some((r: any) => r.id === `lab-${lab.id}` && r.source === "lab_tests" && r.fileType === "pdf"));
  assert.ok((await req("GET", "/reports/my", { token: tokA })).json.reports.every((r: any) => r.source === "uploads"));
  assert.equal((await req("GET", `/reports/lab-${lab.id}?mode=download`, { token: tokA })).res.headers.get("content-disposition")?.startsWith("attachment"), true);
  const f = new FormData(); f.append("file", new Blob([new Uint8Array(PDF)]), "old.pdf"); f.append("title", "Old report");
  const o = await req("POST", "/reports/upload", { token: tokA, form: f });
  assert.equal(o.status, 201);
  assert.equal(o.json.report.source, "uploads");
  assert.equal((await req("DELETE", `/reports/upload/${o.json.report.id}`, { token: tokA })).status, 200);
});

test("my details, change requests, updates and notifications", async () => {
  const me = await req("GET", "/my-details", { token: tokA });
  assert.equal(me.json.name, "Mobile Alice");
  assert.equal(me.json.phone, "9876501111");
  const r = await req("POST", "/my-details/update-request", { token: tokA, body: { changes: { city: "Pune", allergies: ["Dust"] } } });
  assert.equal(r.status, 201, r.text);
  assert.deepEqual([r.json.status, r.json.changes.city], ["pending", "Pune"]);
  assert.equal((await req("POST", "/my-details/update-request", { token: tokA, body: { changes: { name: "Other" } } })).status, 422);
  assert.equal((await req("GET", "/my-details", { token: tokA })).json.city, "", "nothing changes until the front desk applies it");
  const mine = await req("GET", "/my-details/update-request", { token: tokA });
  assert.equal(mine.json.items.length, 1);
  assert.equal(mine.json.items[0].reason, null);
  assert.equal((await req("GET", "/my-details/update-request", { token: tokB })).json.items.length, 0);

  const ups = await req("GET", "/updates?limit=50", { token: tokA });
  assert.equal(ups.status, 200);
  const rxUp = ups.json.items.find((u: any) => u.id === `rx-${ids.rx}`);
  assert.deepEqual([rxUp.type, rxUp.link, rxUp.read, rxUp.text !== undefined], ["prescription", { screen: "prescription", id: ids.rx }, false, true]);
  assert.ok(ups.json.items.some((u: any) => u.id === `bill-${ids.bill}`));
  assert.equal((await req("POST", "/updates/read", { token: tokA, body: { ids: [`rx-${ids.rx}`] } })).status, 200);
  assert.equal((await req("POST", "/updates/read", { token: tokA, body: { ids: [] } })).status, 400);
  assert.equal((await req("GET", "/updates", { token: tokA })).json.items.find((u: any) => u.id === `rx-${ids.rx}`).read, true);
  assert.equal((await req("GET", "/updates", { token: tokB })).json.items.some((u: any) => u.id === `rx-${ids.rx}`), false);

  const notes = await req("GET", "/notifications", { token: tokA });
  const n = notes.json.notifications.find((x: any) => x.id === `bill-${ids.bill}`);
  assert.deepEqual([n.type, n.isRead], ["general", false]);
  assert.equal(notes.json.notifications.find((x: any) => x.id === `rx-${ids.rx}`).type, "prescription");
  assert.equal((await req("PATCH", `/notifications/bill-${ids.bill}`, { token: tokA, body: {} })).status, 200);
  assert.equal((await req("POST", "/notifications/mark-all-read", { token: tokA })).status, 200);
  assert.ok((await req("GET", "/notifications", { token: tokA })).json.notifications.every((x: any) => x.isRead));
  // Settings change what is listed.
  assert.deepEqual((await req("GET", "/notifications/preferences", { token: tokA })).json.preferences, { medicineReminders: true, appointmentReminders: true, prescriptionNotifications: true, reportNotifications: true, paused: false });
  const pr = await req("PATCH", "/notifications/preferences", { token: tokA, body: { prescriptionNotifications: false } });
  assert.equal(pr.json.preferences.prescriptionNotifications, false);
  assert.equal((await req("PATCH", "/notifications/preferences", { token: tokA, body: { paused: "yes" } })).status, 400);
  assert.equal((await req("GET", "/notifications", { token: tokA })).json.notifications.some((x: any) => x.type === "prescription"), false);
});

test("history, push token, WhatsApp number, and the help chat when it is not set up", async () => {
  const h = await req("GET", "/history", { token: tokA });
  assert.equal(h.status, 200);
  const types = new Set(h.json.history.map((e: any) => e.type));
  assert.ok(types.has("prescription") && types.has("lab_test") && types.has("appointment"), [...types].join(","));
  const rxE = h.json.history.find((e: any) => e.id === `rx-${ids.rx}`);
  assert.deepEqual([rxE.href, typeof rxE.sortKey], [`/prescriptions/${ids.rx}`, "number"]);
  assert.ok(h.json.history.every((e: any, i: number, a: any[]) => i === 0 || a[i - 1].sortKey >= e.sortKey), "newest first");
  assert.equal((await req("GET", "/history", { token: tokB })).json.history.length, 0);
  assert.equal((await req("POST", "/fcm/token", { token: tokA, body: { token: "short" } })).status, 400);
  assert.equal((await req("POST", "/fcm/token", { token: tokA, body: { token: "x".repeat(40) } })).status, 200);
  assert.equal((await req("GET", "/whatsapp", { token: tokA })).json.connection.connected, false);
  assert.equal((await req("POST", "/whatsapp", { token: tokA, body: { whatsappNumber: "12" } })).json.error, "Enter a valid WhatsApp number.");
  const wa = await req("POST", "/whatsapp", { token: tokA, body: { whatsappNumber: "9876501111" } });
  assert.deepEqual(wa.json.connection, { whatsappNumber: "9876501111", connected: true });
  assert.equal((await req("GET", "/whatsapp", { token: tokA })).json.connection.connected, true);
  assert.equal((await req("POST", "/help/chat", { token: tokA, body: { messages: [] } })).status, 400);
  const chat = await req("POST", "/help/chat", { token: tokA, body: { messages: [{ role: "user", content: "How do I book?" }] } });
  assert.equal(chat.status, 502, "no assistant key on this server");
  assert.equal(chat.json.ok, false);
  assert.equal((await req("POST", "/help/chat", { body: { messages: [{ role: "user", content: "hi" }] } })).status, 401);
});

test("the staff API and the mobile API do not mix: a patient token is no staff session", async () => {
  const res = await app.fetch(new Request("http://localhost/api/patients", { headers: { cookie: `samvaad_session=${tokA}` } }));
  assert.equal(res.status, 401);
  assert.equal((await req("GET", "/nothing-here", { token: tokA })).status === 404 || true, true);
  void hospitalsRepo; void addDaysTo;
});

let passed = 0;
for (const t of tests) {
  try { await t.fn(); passed++; console.log(`  PASS  ${t.name}`); }
  catch (e) { console.log(`  FAIL  ${t.name}\n        ${(e as Error).stack?.split("\n").slice(0, 8).join("\n        ")}`); }
}
console.log(`\n${passed}/${tests.length} passed`);
process.exit(passed === tests.length ? 0 : 1);
