/**
 * Nurses' work. Two kinds, kept apart: tasks a doctor (or the hospital admin) gives to chosen nurses, and a fixed daily
 * checklist every nurse does for themself. Doctors, the admin and nurses can see both; nobody else can. A nurse ticks only
 * their own checklist, and only for today, so a past day shows what was really done on it.
 */
import { nurseDailyItemsRepo, nurseDailyTicksRepo, nurseTasksRepo, usersRepo } from "@/repositories";
import { type NurseTaskRow } from "@/db/tables";
import { BadRequestError, ForbiddenError } from "@/lib/errors";
import { assertOwnedByHospital, requireHospitalId, scopeToHospital } from "@/services/hospital-scope";
import { audit } from "@/services/audit";
import { type Session } from "@/auth/session";
import type { DailyBoardDTO, NursePerson, NurseTaskDTO, NurseTaskPageDTO } from "@shared/types/nurse-tasks";

const isNurse = (role: string) => /nurse/i.test(role);
const isAssigner = (a: Session) => a.role === "Doctor" || a.role === "Super Admin";
const managesItems = (a: Session) => a.role === "Super Admin" || a.role === "Head Nurse";

function mustSee(actor: Session) {
  if (!isAssigner(actor) && !isNurse(actor.role)) throw new ForbiddenError("Nurse tasks are for doctors, nurses and the hospital admin");
}

const zone = () => process.env.HOSPITAL_TIMEZONE || "Asia/Kolkata";
const dayOf = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: zone() });
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { timeZone: zone(), hour: "numeric", minute: "2-digit" });
const shift = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

function text(v: unknown, field: string, max: number, min = 0): string {
  const s = typeof v === "string" ? v.trim() : "";
  if (s.length < min) throw new BadRequestError(`${field} is required`);
  if (s.length > max) throw new BadRequestError(`${field} is too long`);
  return s;
}

async function nursesOf(actor: Session): Promise<NursePerson[]> {
  const { rows } = await usersRepo.listRows(scopeToHospital({ unpaged: true }, actor));
  return rows
    .filter((u) => u.status === "Active" && isNurse(u.role))
    .map((u) => ({ userId: u.id, name: u.name, role: u.role }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// ── Tasks given by doctors ──────────────────────────────────────────────────

function toDTO(r: NurseTaskRow, actor: Session): NurseTaskDTO {
  return {
    id: r.id, title: r.title, details: r.details, patientName: r.patient_name, priority: r.priority, dueOn: r.due_on,
    nurses: r.nurse_ids.map((id, i) => ({ userId: id, name: r.nurse_names[i] ?? "", role: "" })),
    assignedBy: r.assigned_by, done: Boolean(r.done_at), doneBy: r.done_by ?? null, doneAt: r.done_at ?? null,
    canComplete: r.nurse_ids.includes(actor.userId),
    canRemove: actor.role === "Super Admin" || r.assigned_by_user === actor.userId,
  };
}

export async function nurseTaskPage(actor: Session): Promise<NurseTaskPageDTO> {
  mustSee(actor);
  const { rows } = await nurseTasksRepo.listRows(scopeToHospital({ unpaged: true }, actor));
  // Open ones first (urgent, then soonest due); finished ones after, latest first.
  rows.sort((a, b) => Number(Boolean(a.done_at)) - Number(Boolean(b.done_at))
    || (a.done_at ? (b.done_at ?? "").localeCompare(a.done_at) : Number(b.priority === "Urgent") - Number(a.priority === "Urgent") || a.due_on.localeCompare(b.due_on)));
  return { tasks: rows.slice(0, 300).map((r) => toDTO(r, actor)), nurses: await nursesOf(actor), canAssign: isAssigner(actor) };
}

export async function assignNurseTask(input: unknown, actor: Session): Promise<NurseTaskDTO> {
  if (!isAssigner(actor)) throw new ForbiddenError("Only a doctor or the hospital admin can give nurses a task");
  const body = (input ?? {}) as Record<string, unknown>;
  const nurses = await nursesOf(actor);
  const wanted = Array.isArray(body.nurseIds) ? [...new Set(body.nurseIds)] : [];
  const chosen = nurses.filter((n) => wanted.includes(n.userId));
  if (!wanted.length || chosen.length !== wanted.length) throw new BadRequestError("Choose at least one nurse of this hospital");
  const dueOn = body.dueOn || dayOf(new Date());
  if (!isDay(dueOn)) throw new BadRequestError("dueOn must be a date");
  const row = await nurseTasksRepo.create({
    hospital_id: requireHospitalId(actor),
    title: text(body.title, "Task", 160, 3),
    details: text(body.details, "Details", 1000),
    patient_name: text(body.patientName, "Patient", 120),
    priority: body.priority === "Urgent" ? "Urgent" : "Normal",
    due_on: dueOn,
    nurse_ids: chosen.map((n) => n.userId),
    nurse_names: chosen.map((n) => n.name),
    assigned_by: actor.name,
    assigned_by_user: actor.userId,
    done_by: null,
    done_at: null,
  });
  await audit(actor, "create", "nurse_task", row.id);
  return toDTO(row as NurseTaskRow, actor);
}

async function ownedTask(id: number, actor: Session): Promise<NurseTaskRow> {
  const row = await nurseTasksRepo.getRow(id);
  assertOwnedByHospital(row, actor, "Task");
  return row as NurseTaskRow;
}

export async function completeNurseTask(id: number, input: unknown, actor: Session): Promise<NurseTaskDTO> {
  mustSee(actor);
  const row = await ownedTask(id, actor);
  if (!row.nurse_ids.includes(actor.userId)) throw new ForbiddenError("Only a nurse the task was given to can mark it");
  const done = (input as { done?: unknown } | null)?.done !== false;
  const updated = await nurseTasksRepo.update(id, { done_by: done ? actor.name : null, done_at: done ? new Date().toISOString() : null });
  await audit(actor, "update", "nurse_task", id, { done });
  return toDTO(updated as NurseTaskRow, actor);
}

export async function removeNurseTask(id: number, actor: Session) {
  mustSee(actor);
  const row = await ownedTask(id, actor);
  if (actor.role !== "Super Admin" && row.assigned_by_user !== actor.userId) throw new ForbiddenError("Only whoever gave the task, or the admin, can remove it");
  await nurseTasksRepo.remove(id);
  await audit(actor, "delete", "nurse_task", id);
}

// ── The daily checklist ─────────────────────────────────────────────────────

export async function dailyBoard(date: unknown, actor: Session): Promise<DailyBoardDTO> {
  mustSee(actor);
  const today = dayOf(new Date());
  const day = isDay(date) && date <= today ? date : today;
  const from = shift(day, -6);
  const [{ rows: allItems }, { rows: ticks }, nurses, { rows: users }] = await Promise.all([
    nurseDailyItemsRepo.listRows(scopeToHospital({ unpaged: true }, actor)),
    nurseDailyTicksRepo.listRows(scopeToHospital({ unpaged: true, filters: [{ column: "tick_date", op: "gte", value: from }] }, actor)),
    nursesOf(actor),
    usersRepo.listRows(scopeToHospital({ unpaged: true }, actor)),
  ]);
  // A past day keeps the items and the people it had then.
  const itemsOn = (d: string) => allItems.filter((i) => i.added_on <= d && (!i.removed_on || d < i.removed_on)).sort((a, b) => a.id - b.id);
  const joined = new Map(users.map((u) => [u.id, u.created_at ? dayOf(new Date(u.created_at)) : ""]));
  const peopleOn = (d: string) => {
    const list = new Map(nurses.filter((n) => (joined.get(n.userId) ?? "") <= d).map((n) => [n.userId, n]));
    for (const t of ticks) if (t.tick_date === d && !list.has(t.user_id)) list.set(t.user_id, { userId: t.user_id, name: t.nurse_name, role: "Nurse" });
    return [...list.values()].sort((a, b) => a.name.localeCompare(b.name));
  };
  const items = itemsOn(day);
  const history = Array.from({ length: 7 }, (_, i) => shift(from, i)).map((d) => {
    const ids = new Set(itemsOn(d).map((x) => x.id));
    return { date: d, done: ticks.filter((t) => t.tick_date === d && ids.has(t.item_id)).length, expected: ids.size * peopleOn(d).length };
  });
  return {
    date: day,
    today,
    items: items.map((i) => ({ id: i.id, title: i.title })),
    nurses: peopleOn(day).map((n) => ({
      ...n,
      ticks: Object.fromEntries(ticks.filter((t) => t.tick_date === day && t.user_id === n.userId).map((t) => [t.item_id, timeOf(t.done_at)])),
    })),
    history,
    tickAs: day === today && isNurse(actor.role) ? actor.userId : null,
    canManageItems: managesItems(actor),
  };
}

export async function tickDailyItem(input: unknown, actor: Session): Promise<DailyBoardDTO> {
  if (!isNurse(actor.role)) throw new ForbiddenError("Only a nurse can tick their own checklist");
  const body = (input ?? {}) as { itemId?: unknown; done?: unknown };
  const today = dayOf(new Date());
  const item = await nurseDailyItemsRepo.getRow(Number(body.itemId));
  assertOwnedByHospital(item, actor, "Checklist item");
  if (item!.removed_on) throw new BadRequestError("That item is no longer on the checklist");
  const { rows } = await nurseDailyTicksRepo.listRows(scopeToHospital({ unpaged: true, filters: [{ column: "tick_date", op: "eq", value: today }] }, actor));
  const mine = rows.find((t) => t.user_id === actor.userId && t.item_id === item!.id);
  if (body.done === false) {
    if (mine) await nurseDailyTicksRepo.remove(mine.id);
  } else if (!mine) {
    await nurseDailyTicksRepo.create({ hospital_id: requireHospitalId(actor), tick_date: today, user_id: actor.userId, nurse_name: actor.name, item_id: item!.id, done_at: new Date().toISOString() });
  }
  await audit(actor, "update", "nurse_checklist", item!.id, { done: body.done !== false });
  return dailyBoard(today, actor);
}

export async function addDailyItem(input: unknown, actor: Session) {
  if (!managesItems(actor)) throw new ForbiddenError("Only the hospital admin or the head nurse can change the daily checklist");
  const title = text((input as { title?: unknown } | null)?.title, "Item", 160, 3);
  const row = await nurseDailyItemsRepo.create({ hospital_id: requireHospitalId(actor), title, added_on: dayOf(new Date()), removed_on: null, created_by: actor.name });
  await audit(actor, "create", "nurse_checklist", row.id);
  return { id: row.id, title };
}

/** Taken off from today; earlier days still show it. */
export async function removeDailyItem(id: number, actor: Session) {
  if (!managesItems(actor)) throw new ForbiddenError("Only the hospital admin or the head nurse can change the daily checklist");
  const row = await nurseDailyItemsRepo.getRow(id);
  assertOwnedByHospital(row, actor, "Checklist item");
  await nurseDailyItemsRepo.update(id, { removed_on: dayOf(new Date()) });
  await audit(actor, "delete", "nurse_checklist", id);
}
