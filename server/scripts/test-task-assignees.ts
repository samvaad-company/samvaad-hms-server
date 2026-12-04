/**
 * Tests for giving one task to several people. In-process, in-memory.
 *
 *   npm run test:task-assignees
 */
import assert from "node:assert/strict";

Object.assign(process.env, { DATABASE_DRIVER: "memory", SESSION_SECRET: "test-session-secret-0123456789abcdef", LOG_LEVEL: "error" });

const { createApp } = await import("@/app");
const { staffRepo } = await import("@/repositories");
const { app } = await createApp();

const login = await app.fetch(new Request("http://localhost/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "kevin.carter@samvaadhospital.in", password: "Samvaad@123" }) }));
const cookie = (login.headers.get("set-cookie") ?? "").split(";")[0];
async function call(method: string, path: string, body?: unknown) {
  const res = await app.fetch(new Request(`http://localhost/api${path}`, { method, headers: { cookie, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }));
  return { status: res.status, data: ((await res.json().catch(() => null)) as { data?: any } | null)?.data };
}

const [a, b] = (await staffRepo.listRows({ unpaged: true })).rows.filter((s) => s.hospital_id === 1);
const outsider = await staffRepo.create({ ...a, id: undefined, hospital_id: 999, name: "Elsewhere Person" } as never);

const made = await call("POST", "/tasks", { title: "Restock the carts", assigneeIds: [a.id, b.id, a.id] });
assert.equal(made.status, 201);
assert.deepEqual(made.data.assigneeIds, [a.id, b.id]);
assert.deepEqual(made.data.assigneeNames, [a.name, b.name]);
for (const person of [a, b]) {
  const mine = await call("GET", `/tasks?all=true&assignee_name=${encodeURIComponent(person.name)}`);
  assert.ok(mine.data.some((t: any) => t.id === made.data.id), `${person.name} sees the shared task`);
}
console.log("  ok  one task reaches everyone it is given to");

assert.equal((await call("POST", "/tasks", { title: "Bad list", assigneeIds: ["x"] })).status, 400);
assert.equal((await call("POST", "/tasks", { title: "Other hospital", assigneeIds: [outsider.id] })).status, 404);
const changed = await call("PATCH", `/tasks/${made.data.id}`, { assigneeIds: [b.id] });
assert.equal(changed.data.assigneeName, b.name);
const moved = await call("PATCH", `/tasks/${made.data.id}`, { status: "Done" });
assert.deepEqual(moved.data.assigneeIds, [b.id]);
console.log("  ok  bad or foreign people are refused; the list can be changed and survives a status change");
console.log("\n2 passed");
process.exit(0);
