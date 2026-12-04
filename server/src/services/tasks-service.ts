/**
 * Task board service — admins set goals and assign tasks to staff; assignees
 * move them across the To Do → In Progress → Blocked → Done workflow.
 */
import { tasksRepo, staffRepo } from "@/repositories";
import { toTaskDTO } from "@/repositories/mappers";
import { type QueryOptions } from "@/db/adapter";
import { type TaskRow } from "@/db/tables";
import { validate, validatePartial } from "@/lib/validation";
import { displayDate, isoDate } from "@/services/helpers";
import { audit } from "@/services/audit";
import { type Session } from "@/auth/session";
import { BadRequestError } from "@/lib/errors";
import { scopeToHospital, assertOwnedByHospital } from "@/services/hospital-scope";

export const TASK_STATUSES = ["To Do", "In Progress", "Blocked", "Done"] as const;
export const TASK_PRIORITIES = ["Low", "Medium", "High", "Urgent"] as const;

const taskSchema = {
  title: { type: "string", required: true, min: 3, max: 160 },
  description: { type: "string", required: false, max: 1000, default: "" },
  goal: { type: "string", required: false, max: 160, default: "" },
  assigneeId: { type: "number", required: false, min: 1 },
  assigneeName: { type: "string", required: false, max: 120, default: "" },
  priority: { type: "enum", required: false, values: TASK_PRIORITIES, default: "Medium" },
  status: { type: "enum", required: false, values: TASK_STATUSES, default: "To Do" },
  dueDate: { type: "string", required: false, max: 40, default: "" },
} as const;

export const TASKS_LIST_CONFIG = {
  searchColumns: ["title", "description", "goal", "assignee_name"],
  filterable: ["status", "priority", "assignee_id", "assignee_name"],
  sortable: ["due_date", "priority", "status", "created_at"],
  defaultSort: [{ column: "id" as const, direction: "asc" as const }],
};

export async function listTasks(options: QueryOptions, actor: Session) {
  // "Tasks of this person" must also find the ones shared with others, which a plain column match would miss.
  const byName = options.filters?.find((f) => f.column === "assignee_name" && f.op === "eq");
  if (!byName) return tasksRepo.list(scopeToHospital(options, actor));
  const rest = { ...options, filters: options.filters!.filter((f) => f !== byName) };
  const { rows } = await tasksRepo.list({ ...scopeToHospital(rest, actor), unpaged: true });
  const mine = rows.filter((t) => t.assigneeNames.includes(String(byName.value)));
  const size = options.pageSize ?? 50;
  return { rows: options.unpaged ? mine : mine.slice(((options.page ?? 1) - 1) * size, (options.page ?? 1) * size), total: mine.length };
}

/** The people picked for a task: staff of this hospital only. */
async function assigneesOf(input: unknown, actor: Session) {
  const raw = (input as { assigneeIds?: unknown }).assigneeIds;
  if (!Array.isArray(raw) || raw.length > 50 || raw.some((x) => !Number.isInteger(x) || (x as number) < 1)) {
    throw new BadRequestError("assigneeIds must be a list of up to 50 staff");
  }
  const people = [];
  for (const id of [...new Set(raw as number[])]) {
    const person = await staffRepo.getRow(id);
    assertOwnedByHospital(person, actor, "Staff member");
    people.push(person!);
  }
  return {
    assignee_ids: people.map((p) => p.id),
    assignee_names: people.map((p) => p.name),
    assignee_id: people[0]?.id ?? null,
    assignee_name: people.map((p) => p.name).join(", ") || "Unassigned",
  };
}
const hasList = (input: unknown) => Boolean(input && typeof input === "object" && "assigneeIds" in input);

export async function getTask(id: number, actor: Session) {
  const row = await tasksRepo.getRow(id);
  assertOwnedByHospital(row, actor, "Task");
  return toTaskDTO(row);
}

async function resolveAssigneeName(
  assigneeId: number | undefined,
  fallback: string | undefined,
): Promise<string> {
  if (assigneeId) {
    const staff = await staffRepo.getRow(assigneeId);
    if (staff) return staff.name;
  }
  return fallback ?? "Unassigned";
}

export async function createTask(input: unknown, actor: Session) {
  const data = validate(taskSchema, input);
  const assigneeName = await resolveAssigneeName(data.assigneeId, data.assigneeName);
  const row = await tasksRepo.create({
    hospital_id: actor.hospitalId,
    title: data.title,
    description: data.description,
    goal: data.goal,
    // One person given the old way, or a list of them.
    ...(hasList(input) ? await assigneesOf(input, actor) : { assignee_id: data.assigneeId ?? null, assignee_name: assigneeName, assignee_ids: data.assigneeId ? [data.assigneeId] : [], assignee_names: assigneeName === "Unassigned" ? [] : [assigneeName] }),
    assigned_by: actor.name,
    priority: data.priority,
    status: data.status,
    due_date: isoDate(data.dueDate) || isoDate(new Date()),
  });
  await audit(actor, "create", "task", row.id);
  return toTaskDTO(row as TaskRow);
}

export async function updateTask(id: number, input: unknown, actor: Session) {
  const existing = await tasksRepo.getRow(id);
  assertOwnedByHospital(existing, actor, "Task");
  const data = validatePartial(taskSchema, input);
  const patch: Record<string, unknown> = {};
  if ("title" in data) patch.title = data.title;
  if ("description" in data) patch.description = data.description;
  if ("goal" in data) patch.goal = data.goal;
  if (hasList(input)) {
    Object.assign(patch, await assigneesOf(input, actor));
  } else if ("assigneeId" in data) {
    patch.assignee_id = data.assigneeId ?? null;
    patch.assignee_name = await resolveAssigneeName(data.assigneeId, data.assigneeName);
    patch.assignee_ids = data.assigneeId ? [data.assigneeId] : [];
    patch.assignee_names = [patch.assignee_name];
  } else if ("assigneeName" in data) {
    patch.assignee_name = data.assigneeName;
    patch.assignee_names = [data.assigneeName];
  }
  if ("priority" in data) patch.priority = data.priority;
  if ("status" in data) patch.status = data.status;
  if ("dueDate" in data) patch.due_date = isoDate(data.dueDate);
  const row = await tasksRepo.update(id, patch);
  await audit(actor, "update", "task", id, patch);
  return toTaskDTO(row as TaskRow);
}

export async function deleteTask(id: number, actor: Session) {
  const existing = await tasksRepo.getRow(id);
  assertOwnedByHospital(existing, actor, "Task");
  await tasksRepo.remove(id);
  await audit(actor, "delete", "task", id);
}
