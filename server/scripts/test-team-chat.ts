/**
 * Tests for the staff chat's access rules (/api/team-chat/*): who may read and write what, hospital isolation, input checks,
 * rate limits, the live stream, and that message text never reaches the logs. In-process, in-memory.
 *
 *   npm run test:teamchat
 */
import assert from "node:assert/strict";

Object.assign(process.env, {
  DATABASE_DRIVER: "memory",
  SESSION_SECRET: "test-session-secret-0123456789abcdef",
  PORTAL_API_KEY: "test-portal-key-0123456789",
  LOG_LEVEL: "debug",
});

// Everything the server logs is kept, to check no message text is in it.
const logged: string[] = [];
for (const level of ["log", "info", "warn", "error", "debug"] as const) console[level] = (...args: unknown[]) => { logged.push(JSON.stringify(args)); };
const say = (line: string) => process.stdout.write(`${line}\n`);

const { createApp } = await import("@/app");
const { usersRepo, auditRepo } = await import("@/repositories");
const { hashPassword } = await import("@/auth/password");
const { app } = await createApp();

const PASSWORD = "Samvaad@123";
const cookies = new Map<string, string>();

async function raw(method: string, path: string, headers: Record<string, string> = {}, body?: string, signal?: AbortSignal) {
  return app.fetch(new Request(`http://localhost${path}`, { method, headers, body, signal }));
}
async function cookieFor(email: string) {
  if (!cookies.has(email)) {
    const res = await raw("POST", "/api/auth/login", { "content-type": "application/json" }, JSON.stringify({ email, password: PASSWORD }));
    assert.equal(res.status, 200, `login ${email}`);
    cookies.set(email, (res.headers.get("set-cookie") ?? "").split(";")[0]);
  }
  return cookies.get(email)!;
}
async function as(email: string, method: string, path: string, body?: unknown) {
  const headers: Record<string, string> = { cookie: await cookieFor(email) };
  if (body !== undefined) headers["content-type"] = "application/json";
  const res = await raw(method, `/api/team-chat${path}`, headers, body === undefined ? undefined : JSON.stringify(body));
  const parsed = (await res.json().catch(() => null)) as { data?: any; error?: { code: string } } | null;
  return { status: res.status, data: parsed?.data, error: parsed?.error, headers: res.headers };
}

const ADMIN = "kevin.carter@samvaadhospital.in"; // Super Admin
const RECEPTION = "deepak.nair@samvaadhospital.in";
const PHARMACIST = "arun.tiwari@samvaadhospital.in";
const NURSE = "rekha.menon@samvaadhospital.in";
const PARTNER = "admin@apexradiology.in"; // radiology centre, no hospital
const LISTED_PARTNER = "reports@scanwell.in"; // an outside partner that has a login inside the hospital
const OUTSIDER = "someone@other-hospital.test";

const outsiderRow = await (async () => {
  await usersRepo.count(); // make sure the store is seeded
  return usersRepo.create({ hospital_id: 999, radiology_center_id: null, lab_center_id: null, name: "Other Hospital Person", email: OUTSIDER, password_hash: await hashPassword(PASSWORD), role: "Super Admin", status: "Active", doctor_id: null });
})();

const idOf = async (email: string) => (await usersRepo.findRow([{ column: "email", op: "eq", value: email }]))!.id;
const ids = { admin: await idOf(ADMIN), reception: await idOf(RECEPTION), pharmacist: await idOf(PHARMACIST), nurse: await idOf(NURSE), partner: await idOf(PARTNER), listedPartner: await idOf(LISTED_PARTNER), outsider: outsiderRow.id };

/** Open the live stream and collect its chat events. */
async function listen(email: string) {
  const ac = new AbortController();
  const res = await raw("GET", "/api/team-chat/stream", { cookie: await cookieFor(email) }, undefined, ac.signal);
  const out = { status: res.status, raw: "", events: () => [...out.raw.matchAll(/event: chat\ndata: (.+)\n/g)].map((m) => JSON.parse(m[1]) as { conversationId: number; messageId: number | null }), close: () => ac.abort() };
  if (res.status === 200 && res.body) {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    void (async () => { try { for (;;) { const { value, done } = await reader.read(); if (done) break; out.raw += decoder.decode(value, { stream: true }); } } catch { /* closed */ } })();
  }
  return out;
}
const settle = () => new Promise((r) => setTimeout(r, 100));

const tests: { name: string; fn: () => Promise<void> }[] = [];
const test = (name: string, fn: () => Promise<void>) => tests.push({ name, fn });

const SECRET = "zebra-confidential-7731";
let direct = 0;
let group = 0;
let everyone = 0;

test("signed-out requests are refused", async () => {
  for (const path of ["/conversations", "/people", "/stream", "/conversations/1/messages"]) {
    assert.equal((await raw("GET", `/api/team-chat${path}`)).status, 401, path);
  }
  assert.equal((await raw("GET", "/api/team-chat/conversations", { cookie: "samvaad_session=forged.token" })).status, 401);
});

test("outside partners have no staff chat, with or without a hospital", async () => {
  assert.equal((await as(LISTED_PARTNER, "GET", "/conversations")).status, 403);
  assert.equal((await as(RECEPTION, "POST", "/conversations", { userId: ids.listedPartner })).status, 404);
  assert.equal((await as(PARTNER, "GET", "/conversations")).status, 403);
  assert.equal((await as(PARTNER, "GET", "/people")).status, 403);
  assert.equal((await as(PARTNER, "GET", "/stream")).status, 403);
});

test("people lists only the active staff of your own hospital, with no account details", async () => {
  const { data, headers } = await as(RECEPTION, "GET", "/people");
  const listed = new Set(data.map((p: { id: number }) => p.id));
  assert.ok(listed.has(ids.admin));
  for (const id of [ids.reception, ids.partner, ids.listedPartner, ids.outsider]) assert.ok(!listed.has(id));
  assert.deepEqual(Object.keys(data[0]).sort(), ["id", "name", "role"]);
  assert.equal(headers.get("cache-control"), "no-store");
});

test("everyone in a hospital shares one channel; another hospital has its own", async () => {
  const mine = (await as(RECEPTION, "GET", "/conversations")).data;
  everyone = mine[0].id;
  assert.equal(mine[0].kind, "everyone");
  assert.equal((await as(NURSE, "GET", "/conversations")).data[0].id, everyone);
  assert.notEqual((await as(OUTSIDER, "GET", "/conversations")).data[0].id, everyone);
  assert.equal((await as(RECEPTION, "POST", `/conversations/${everyone}/messages`, { body: "Good morning all" })).status, 201);
  assert.equal((await as(NURSE, "GET", "/conversations")).data[0].unread, 1);
  assert.equal((await as(RECEPTION, "GET", "/conversations")).data[0].unread, 0);
  assert.equal((await as(OUTSIDER, "GET", `/conversations/${everyone}/messages`)).status, 404);
  assert.equal((await as(OUTSIDER, "POST", `/conversations/${everyone}/messages`, { body: "hi" })).status, 404);
});

test("a one-to-one chat: delivered, unread until read, and private even from the hospital admin", async () => {
  const opened = await as(RECEPTION, "POST", "/conversations", { userId: ids.pharmacist });
  assert.equal(opened.status, 201);
  direct = opened.data.id;
  assert.equal((await as(PHARMACIST, "POST", "/conversations", { userId: ids.reception })).data.id, direct, "one chat per pair");
  const sent = await as(RECEPTION, "POST", `/conversations/${direct}/messages`, { body: SECRET });
  assert.equal(sent.status, 201);
  const theirs = (await as(PHARMACIST, "GET", "/conversations")).data.find((c: { id: number }) => c.id === direct);
  assert.equal(theirs.unread, 1);
  assert.equal(theirs.lastMessage.body, SECRET);
  await as(PHARMACIST, "POST", `/conversations/${direct}/read`, { messageId: sent.data.id });
  assert.equal((await as(PHARMACIST, "GET", "/conversations")).data.find((c: { id: number }) => c.id === direct).unread, 0);

  for (const intruder of [ADMIN, NURSE, OUTSIDER]) {
    assert.equal((await as(intruder, "GET", `/conversations/${direct}/messages`)).status, 404, intruder);
    assert.equal((await as(intruder, "POST", `/conversations/${direct}/messages`, { body: "let me in" })).status, 404, intruder);
    assert.equal((await as(intruder, "POST", `/conversations/${direct}/read`, { messageId: sent.data.id })).status, 404, intruder);
    assert.equal((await as(intruder, "PATCH", `/conversations/${direct}`, { add: [ids.nurse] })).status, 404, intruder);
    assert.equal((await as(intruder, "DELETE", `/conversations/${direct}/members`)).status, 404, intruder);
    assert.ok(!(await as(intruder, "GET", "/conversations")).data.some((c: { id: number }) => c.id === direct), intruder);
  }
});

test("you can't chat with someone outside your hospital, or with yourself", async () => {
  for (const userId of [ids.outsider, ids.partner, 123456]) {
    assert.equal((await as(RECEPTION, "POST", "/conversations", { userId })).status, 404);
    assert.equal((await as(RECEPTION, "POST", "/conversations", { name: "x", memberIds: [userId] })).status, 404);
  }
  assert.equal((await as(RECEPTION, "POST", "/conversations", { userId: ids.reception })).status, 400);
});

test("groups: only members read, only the admin manages, removal cuts access, newcomers get no history", async () => {
  group = (await as(NURSE, "POST", "/conversations", { name: "Night shift", memberIds: [ids.reception] })).data.id;
  assert.equal((await as(NURSE, "POST", `/conversations/${group}/messages`, { body: "before pharmacist joined" })).status, 201);
  assert.equal((await as(PHARMACIST, "GET", `/conversations/${group}/messages`)).status, 404);
  assert.equal((await as(ADMIN, "GET", `/conversations/${group}/messages`)).status, 404);
  assert.equal((await as(RECEPTION, "PATCH", `/conversations/${group}`, { add: [ids.pharmacist] })).status, 403);
  assert.equal((await as(NURSE, "PATCH", `/conversations/${group}`, { add: [ids.outsider] })).status, 404);

  assert.equal((await as(NURSE, "PATCH", `/conversations/${group}`, { add: [ids.pharmacist] })).status, 200);
  assert.deepEqual((await as(PHARMACIST, "GET", `/conversations/${group}/messages`)).data.messages, []);
  assert.equal((await as(PHARMACIST, "GET", "/conversations")).data.find((c: { id: number }) => c.id === group).lastMessage, null);
  await as(NURSE, "POST", `/conversations/${group}/messages`, { body: "welcome" });
  const seen = (await as(PHARMACIST, "GET", `/conversations/${group}/messages?before=999999`)).data.messages;
  assert.deepEqual(seen.map((m: { body: string }) => m.body), ["welcome"]);

  assert.equal((await as(NURSE, "PATCH", `/conversations/${group}`, { remove: [ids.pharmacist] })).status, 200);
  assert.equal((await as(PHARMACIST, "GET", `/conversations/${group}/messages`)).status, 404);
  assert.equal((await as(PHARMACIST, "POST", `/conversations/${group}/messages`, { body: "still here?" })).status, 404);
});

test("when the only admin leaves a group, someone else becomes admin", async () => {
  assert.equal((await as(NURSE, "DELETE", `/conversations/${group}/members`)).status, 204);
  assert.equal((await as(NURSE, "GET", `/conversations/${group}/messages`)).status, 404);
  assert.equal((await as(RECEPTION, "GET", "/conversations")).data.find((c: { id: number }) => c.id === group).canManage, true);
});

test("input is checked: empty, too long, not text, not JSON, odd ids; hidden characters are removed", async () => {
  const path = `/conversations/${direct}/messages`;
  for (const body of ["", "   ", "x".repeat(4001), 42, { $ne: null }, ["a"]]) assert.equal((await as(RECEPTION, "POST", path, { body })).status, 422, JSON.stringify(body).slice(0, 30));
  assert.equal((await as(RECEPTION, "POST", path, { body: "x".repeat(40_000) })).status, 400);
  assert.equal((await raw("POST", `/api/team-chat${path}`, { cookie: await cookieFor(RECEPTION), "content-type": "text/plain" }, JSON.stringify({ body: "form post" }))).status, 400);
  for (const id of ["abc", "-1", "1e3", "0"]) assert.equal((await as(RECEPTION, "GET", `/conversations/${id}/messages`)).status, 404, id);
  assert.equal((await as(RECEPTION, "POST", path, { body: "safe‮text\u0000 <script>alert(1)</script>" })).data.body, "safetext <script>alert(1)</script>");
  assert.equal((await as(RECEPTION, "POST", "/conversations", { name: "y".repeat(61), memberIds: [ids.nurse] })).status, 422);
});

test("the sender in the request body is ignored", async () => {
  const sent = await as(RECEPTION, "POST", `/conversations/${direct}/messages`, { body: "who am I", senderId: ids.admin, sender_id: ids.admin, hospital_id: 999 });
  assert.equal(sent.data.senderId, ids.reception);
});

test("the live stream tells only the people in the conversation, and carries no text", async () => {
  const [member, admin, outsider] = [await listen(PHARMACIST), await listen(ADMIN), await listen(OUTSIDER)];
  await as(RECEPTION, "POST", `/conversations/${direct}/messages`, { body: `${SECRET} again` });
  await settle();
  assert.equal(member.events().filter((e) => e.conversationId === direct).length, 1);
  assert.equal(admin.events().length, 0);
  assert.equal(outsider.events().length, 0);
  assert.ok(!member.raw.includes(SECRET));
  await as(RECEPTION, "POST", `/conversations/${everyone}/messages`, { body: "to all" });
  await settle();
  assert.equal(admin.events().length, 1);
  assert.equal(outsider.events().length, 0);
  for (const s of [member, admin, outsider]) s.close();
});

test("a deactivated account loses the chat at once, though its session is still signed in", async () => {
  await cookieFor(PHARMACIST);
  await usersRepo.update(ids.pharmacist, { status: "Inactive" });
  assert.equal((await as(PHARMACIST, "GET", "/conversations")).status, 403);
  assert.equal((await as(PHARMACIST, "GET", `/conversations/${direct}/messages`)).status, 403);
  assert.equal((await as(RECEPTION, "POST", `/conversations/${direct}/messages`, { body: "are you there" })).status, 400);
  assert.ok(!(await as(RECEPTION, "GET", "/people")).data.some((p: { id: number }) => p.id === ids.pharmacist));
  await usersRepo.update(ids.pharmacist, { status: "Active" });
});

test("sending is rate limited", async () => {
  let limited = 0;
  for (let i = 0; i < 40; i++) if ((await as(NURSE, "POST", `/conversations/${everyone}/messages`, { body: `n${i}` })).status === 429) limited++;
  assert.ok(limited >= 8, `only ${limited} refused`);
});

test("long histories page without gaps", async () => {
  const first = (await as(ADMIN, "GET", `/conversations/${everyone}/messages`)).data;
  const total = first.messages.length;
  assert.ok(total <= 50);
  const newest = first.messages[total - 1].id;
  assert.deepEqual((await as(ADMIN, "GET", `/conversations/${everyone}/messages?after=${newest}`)).data, { messages: [], hasMore: false });
  const older = (await as(ADMIN, "GET", `/conversations/${everyone}/messages?before=${first.messages[0].id}`)).data;
  assert.ok(older.messages.every((m: { id: number }) => m.id < first.messages[0].id));
});

test("message text is in neither the logs nor the audit trail", async () => {
  assert.ok(logged.length > 0, "logs were captured");
  assert.ok(!logged.some((l) => l.includes(SECRET)));
  const { rows } = await auditRepo.listRows({ unpaged: true });
  assert.ok(rows.some((r) => (r as { entity?: string }).entity === "team_group"));
  assert.ok(!JSON.stringify(rows).includes(SECRET));
});

let failed = 0;
for (const t of tests) {
  try {
    await t.fn();
    say(`  ok   ${t.name}`);
  } catch (err) {
    failed++;
    say(`  FAIL ${t.name}\n       ${err instanceof Error ? err.message : String(err)}`);
  }
}
say(`\n${tests.length - failed}/${tests.length} passed`);
process.exit(failed ? 1 : 0);
