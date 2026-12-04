/**
 * Tests for nurse tasks and the daily nurse checklist: who may give, see, tick and manage; hospital isolation. In-memory.
 *
 *   npm run test:nurse-tasks
 */
import assert from "node:assert/strict";

Object.assign(process.env, { DATABASE_DRIVER: "memory", SESSION_SECRET: "test-session-secret-0123456789abcdef", LOG_LEVEL: "error" });

const { createApp } = await import("@/app");
const { usersRepo, nurseDailyTicksRepo } = await import("@/repositories");
const { hashPassword } = await import("@/auth/password");
const { app } = await createApp();

const PASSWORD = "Samvaad@123";
await usersRepo.count();
const make = async (email: string, role: string, hospital_id = 1) =>
  usersRepo.create({ hospital_id, radiology_center_id: null, lab_center_id: null, name: email.split("@")[0], email, password_hash: await hashPassword(PASSWORD), role, status: "Active", doctor_id: null });
const nurse = await make("nurse.one@test.in", "Head Nurse");
const other = await make("nurse.two@test.in", "Staff Nurse");
await make("doc@test.in", "Doctor");
await make("desk@test.in", "Receptionist");
await make("outsider@test.in", "Super Admin", 999);

const cookies = new Map<string, string>();
async function call(email: string | null, method: string, path: string, body?: unknown) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (email) {
    if (!cookies.has(email)) {
      const res = await app.fetch(new Request("http://localhost/api/auth/login", { method: "POST", headers, body: JSON.stringify({ email, password: PASSWORD }) }));
      assert.equal(res.status, 200, `login ${email}`);
      cookies.set(email, (res.headers.get("set-cookie") ?? "").split(";")[0]);
    }
    headers.cookie = cookies.get(email)!;
  }
  const res = await app.fetch(new Request(`http://localhost/api${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined }));
  return { status: res.status, data: ((await res.json().catch(() => null)) as { data?: any } | null)?.data };
}
const ADMIN = "kevin.carter@samvaadhospital.in";

assert.equal((await call(null, "GET", "/nurse-tasks")).status, 401);
for (const path of ["/nurse-tasks", "/nurse-tasks/daily"]) assert.equal((await call("desk@test.in", "GET", path)).status, 403);
const task = { title: "Check the drain output", nurseIds: [nurse.id] };
assert.equal((await call("nurse.one@test.in", "POST", "/nurse-tasks", task)).status, 403);
const given = await call("doc@test.in", "POST", "/nurse-tasks", task);
assert.equal(given.status, 201);
assert.equal((await call("doc@test.in", "POST", "/nurse-tasks", { ...task, nurseIds: [999999] })).status, 400);
assert.equal((await call("nurse.two@test.in", "PATCH", `/nurse-tasks/${given.data.id}`, { done: true })).status, 403);
assert.equal((await call("outsider@test.in", "DELETE", `/nurse-tasks/${given.data.id}`)).status, 404);
const done = await call("nurse.one@test.in", "PATCH", `/nurse-tasks/${given.data.id}`, { done: true });
assert.equal(done.data.done, true);
assert.equal((await call(ADMIN, "GET", "/nurse-tasks")).data.tasks[0].doneBy, "nurse.one");
console.log("  ok  a doctor gives a task; only its nurse completes it; others are kept out");

assert.equal((await call("doc@test.in", "POST", "/nurse-tasks/daily/items", { title: "Crash cart" })).status, 403);
const item = await call(ADMIN, "POST", "/nurse-tasks/daily/items", { title: "Crash cart" });
assert.equal(item.status, 201);
assert.equal((await call("doc@test.in", "POST", "/nurse-tasks/daily", { itemId: item.data.id })).status, 403);
assert.equal((await call("nurse.two@test.in", "POST", "/nurse-tasks/daily", { itemId: item.data.id })).status, 200);
await call("nurse.two@test.in", "POST", "/nurse-tasks/daily", { itemId: item.data.id });
assert.equal((await nurseDailyTicksRepo.listRows({ unpaged: true })).rows.length, 1);
const board = (await call("doc@test.in", "GET", "/nurse-tasks/daily")).data;
const row = (id: number) => board.nurses.find((n: any) => n.userId === id);
assert.ok(row(other.id).ticks[item.data.id]);
assert.deepEqual(row(nurse.id).ticks, {});
assert.equal(board.tickAs, null);
assert.equal(board.history.at(-1).done, 1);
assert.equal(board.history.at(-1).expected, board.nurses.length);
assert.equal((await call("outsider@test.in", "GET", "/nurse-tasks/daily")).data.items.length, 0);
assert.equal((await call("outsider@test.in", "DELETE", `/nurse-tasks/daily/items/${item.data.id}`)).status, 404);
await call(ADMIN, "DELETE", `/nurse-tasks/daily/items/${item.data.id}`);
assert.equal((await call(ADMIN, "GET", "/nurse-tasks/daily")).data.items.length, 0);
console.log("  ok  nurses tick only their own; doctors and admin see who did what");
console.log("\n2 passed");
process.exit(0);
