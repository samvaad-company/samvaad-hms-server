/**
 * Staff chat: the hospital-wide "Everyone" channel, one-to-one chats and groups.
 *
 * Access rules, all enforced here on every call:
 *  - only an active employee account of a hospital (never a radiology/lab partner or the platform operator);
 *  - everything is scoped to the actor's own hospital;
 *  - a one-to-one chat or group is visible only to its members — a hospital's admins included;
 *  - anything a person may not see answers "not found", so ids can't be probed.
 * Message text is never logged or written to the audit trail.
 */
import { randomUUID } from "node:crypto";
import { type Session } from "@/auth/session";
import { type Filter } from "@/db/adapter";
import { type TeamConversationRow, type TeamMemberRow, type TeamMessageRow, type UserRow } from "@/db/tables";
import { teamConversationsRepo, teamMembersRepo, teamMessagesRepo, usersRepo } from "@/repositories";
import { publishChat } from "@/lib/chat-bus";
import { BadRequestError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { withKeyLocks } from "@/lib/key-lock";
import { enforceRate } from "@/lib/rate-limit";
import { audit } from "@/services/audit";
import { requireHospitalId } from "@/services/hospital-scope";
import {
  CHAT_GROUP_NAME_MAX, CHAT_MESSAGE_MAX, hasStaffChat,
  type ChatConversationDTO, type ChatMessageDTO, type ChatMessagePageDTO, type ChatPersonDTO,
} from "@shared/types/team-chat";

export const EVERYONE_TITLE = "Everyone";
const PAGE_SIZE = 50;
const GROUP_MEMBERS_MAX = 200;
const MINUTE = 60_000;

const eq = (column: string, value: unknown): Filter => ({ column, op: "eq", value });

/** An account that can be chatted with: an active employee. */
const canChat = (u: UserRow | undefined): boolean => !!u && u.status === "Active" && hasStaffChat({ hospitalId: u.hospital_id, role: u.role });

/** The actor's hospital, after checking their account still exists there and is active (a session outlives a deactivation). */
export async function chatHospital(actor: Session): Promise<number> {
  const hid = requireHospitalId(actor);
  const user = await usersRepo.getRow(actor.userId);
  if (!user || user.hospital_id !== hid || !canChat(user)) throw new ForbiddenError("Your account can't use the staff chat");
  return hid;
}

/** Every account of the hospital, by id (inactive ones too, so old messages keep their author's name). */
async function directory(hid: number): Promise<Map<number, UserRow>> {
  const { rows } = await usersRepo.listRows({ unpaged: true, filters: [eq("hospital_id", hid)] });
  return new Map(rows.map((u) => [u.id, u]));
}
const person = (u: UserRow): ChatPersonDTO => ({ id: u.id, name: u.name, role: u.role });

// ── Input ──

/** Control characters and the invisible direction overrides that can make text read differently from what it says. */
const UNSAFE_CHARS = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F‪-‮⁦-⁩]/g;

function cleanText(value: unknown, field: string, max: number): string {
  const fail = (message: string) => new ValidationError([{ field, message }]);
  if (typeof value !== "string") throw fail(`${field} must be text`);
  const text = value.replace(/\r\n?/g, "\n").replace(UNSAFE_CHARS, "").trim();
  if (!text) throw fail(`${field} is required`);
  if (text.length > max) throw fail(`${field} must be at most ${max} characters`);
  return text;
}
const object = (input: unknown): Record<string, unknown> => (typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {});

export function toId(value: unknown, what = "Conversation"): number {
  const n = typeof value === "number" ? value : typeof value === "string" && /^\d{1,15}$/.test(value) ? Number(value) : NaN;
  if (!Number.isSafeInteger(n) || n <= 0) throw new NotFoundError(what);
  return n;
}

function idList(value: unknown, field: string): number[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > GROUP_MEMBERS_MAX) throw new ValidationError([{ field, message: `${field} must be a list of at most ${GROUP_MEMBERS_MAX} people` }]);
  return [...new Set(value.map((v) => toId(v, "Person")))];
}

/** Ids of people who can be added to a chat: active accounts of this hospital, and nobody else. */
function colleagues(value: unknown, field: string, people: Map<number, UserRow>, actor: Session): number[] {
  const ids = idList(value, field).filter((id) => id !== actor.userId);
  for (const id of ids) if (!canChat(people.get(id))) throw new NotFoundError("Person");
  return ids;
}

// ── Access ──

const membershipsOf = async (conversationId: number) => (await teamMembersRepo.listRows({ unpaged: true, filters: [eq("conversation_id", conversationId)] })).rows;
const membershipOf = (conversationId: number, userId: number) => teamMembersRepo.findRow([eq("conversation_id", conversationId), eq("user_id", userId)]);

interface Access { hid: number; conversation: TeamConversationRow; membership: TeamMemberRow | null }

/** The one gate every request about a conversation goes through. */
async function open(conversationId: unknown, actor: Session): Promise<Access> {
  const hid = await chatHospital(actor);
  const conversation = await teamConversationsRepo.getRow(toId(conversationId));
  if (!conversation || conversation.hospital_id !== hid) throw new NotFoundError("Conversation");
  const membership = await membershipOf(conversation.id, actor.userId);
  if (conversation.kind !== "everyone" && !membership) throw new NotFoundError("Conversation");
  return { hid, conversation, membership };
}

async function addMember(hid: number, conversationId: number, userId: number, role: TeamMemberRow["role"], from = 0): Promise<TeamMemberRow> {
  return withKeyLocks([`chat-member:${conversationId}:${userId}`], async () => {
    const existing = await membershipOf(conversationId, userId);
    if (existing) return existing;
    try {
      return await teamMembersRepo.create({ hospital_id: hid, conversation_id: conversationId, user_id: userId, role, from_message_id: from, last_read_message_id: from });
    } catch (err) {
      const raced = await membershipOf(conversationId, userId); // another API process added them first
      if (raced) return raced;
      throw err;
    }
  });
}

/** Find a conversation by its unique key, creating it the first time. */
async function byKey(key: string, values: Record<string, unknown>): Promise<TeamConversationRow> {
  return withKeyLocks([`chat:${key}`], async () => {
    const existing = await teamConversationsRepo.findRow([eq("key", key)]);
    if (existing) return existing;
    try {
      return await teamConversationsRepo.create({ ...values, key, last_message_id: 0 });
    } catch (err) {
      const raced = await teamConversationsRepo.findRow([eq("key", key)]);
      if (raced) return raced;
      throw err;
    }
  });
}

// ── Reading ──

const toMessage = (m: TeamMessageRow, people: Map<number, UserRow>): ChatMessageDTO => ({
  id: m.id, conversationId: m.conversation_id, senderId: m.sender_id, senderName: people.get(m.sender_id)?.name ?? "Former staff", body: m.body, createdAt: m.created_at,
});

async function describe(c: TeamConversationRow, membership: TeamMemberRow | null, people: Map<number, UserRow>, actor: Session): Promise<ChatConversationDTO> {
  const from = membership?.from_message_id ?? 0;
  const readUpTo = Math.max(from, membership?.last_read_message_id ?? 0);
  const [last, unread, members] = await Promise.all([
    c.last_message_id > from ? teamMessagesRepo.getRow(c.last_message_id) : null,
    c.last_message_id > readUpTo
      ? teamMessagesRepo.count({ filters: [eq("conversation_id", c.id), { column: "id", op: "gt", value: readUpTo }, { column: "sender_id", op: "neq", value: actor.userId }] })
      : 0,
    c.kind === "everyone" ? Promise.resolve([] as TeamMemberRow[]) : membershipsOf(c.id),
  ]);
  let peer: ChatConversationDTO["peer"] = null;
  if (c.kind === "direct") {
    const other = people.get(members.find((m) => m.user_id !== actor.userId)?.user_id ?? 0);
    if (other) peer = { ...person(other), active: canChat(other) };
  }
  return {
    id: c.id,
    kind: c.kind,
    title: c.kind === "everyone" ? EVERYONE_TITLE : c.kind === "group" ? c.name : peer?.name ?? "Former staff",
    peer,
    members: c.kind === "group"
      ? members.flatMap((m) => { const u = people.get(m.user_id); return u ? [{ ...person(u), admin: m.role === "admin" }] : []; }).sort((a, b) => a.name.localeCompare(b.name))
      : [],
    canManage: c.kind === "group" && membership?.role === "admin",
    unread,
    lastMessage: last ? toMessage(last, people) : null,
  };
}

const readLimit = (actor: Session) => enforceRate(`chat:read:${actor.userId}`, 300, MINUTE);

export async function listPeople(actor: Session): Promise<ChatPersonDTO[]> {
  const hid = await chatHospital(actor);
  await readLimit(actor);
  return [...(await directory(hid)).values()].filter((u) => canChat(u) && u.id !== actor.userId).map(person).sort((a, b) => a.name.localeCompare(b.name));
}

/** The actor's conversations: the hospital channel first, then the most recently active. */
export async function listConversations(actor: Session): Promise<ChatConversationDTO[]> {
  const hid = await chatHospital(actor);
  await readLimit(actor);
  const everyone = await byKey(`everyone:${hid}`, { hospital_id: hid, kind: "everyone", name: "", created_by: null });
  await addMember(hid, everyone.id, actor.userId, "member");
  const [{ rows: mine }, people] = await Promise.all([
    teamMembersRepo.listRows({ unpaged: true, filters: [eq("user_id", actor.userId), eq("hospital_id", hid)] }),
    directory(hid),
  ]);
  const { rows: conversations } = await teamConversationsRepo.listRows({ unpaged: true, filters: [eq("hospital_id", hid), { column: "id", op: "in", value: mine.map((m) => m.conversation_id) }] });
  const byId = new Map(mine.map((m) => [m.conversation_id, m]));
  // A one-to-one chat nobody has written in yet is only shown to the person who opened it.
  const shown = conversations.filter((c) => c.kind !== "direct" || c.last_message_id > 0 || c.created_by === actor.userId);
  shown.sort((a, b) => Number(b.kind === "everyone") - Number(a.kind === "everyone") || b.last_message_id - a.last_message_id || b.id - a.id);
  return Promise.all(shown.map((c) => describe(c, byId.get(c.id) ?? null, people, actor)));
}

async function one(conversationId: number, actor: Session): Promise<ChatConversationDTO> {
  const { hid, conversation, membership } = await open(conversationId, actor);
  return describe(conversation, membership, await directory(hid), actor);
}

/** The newest page; `before` pages back through history, `after` fetches what arrived since. */
export async function listMessages(conversationId: unknown, query: { before?: string | null; after?: string | null }, actor: Session): Promise<ChatMessagePageDTO> {
  const { hid, conversation, membership } = await open(conversationId, actor);
  await readLimit(actor);
  const after = Math.max(membership?.from_message_id ?? 0, query.after ? toId(query.after, "Message") : 0);
  const filters: Filter[] = [eq("conversation_id", conversation.id), { column: "id", op: "gt", value: after }];
  if (query.before) filters.push({ column: "id", op: "lt", value: toId(query.before, "Message") });
  const forward = !!query.after;
  const { rows } = await teamMessagesRepo.listRows({ filters, sort: [{ column: "id", direction: forward ? "asc" : "desc" }], page: 1, pageSize: PAGE_SIZE + 1 });
  const page = rows.slice(0, PAGE_SIZE);
  if (!forward) page.reverse();
  const people = await directory(hid);
  return { messages: page.map((m) => toMessage(m, people)), hasMore: rows.length > PAGE_SIZE };
}

// ── Writing ──

/** Tell the open screens of everyone in the conversation that there is a new message. */
export async function announceMessage(m: TeamMessageRow): Promise<void> {
  const conversation = await teamConversationsRepo.getRow(m.conversation_id);
  if (!conversation || conversation.hospital_id !== m.hospital_id) return;
  const to = conversation.kind === "everyone" ? ("all" as const) : new Set((await membershipsOf(conversation.id)).map((x) => x.user_id));
  publishChat({ hospitalId: m.hospital_id, conversationId: conversation.id, messageId: m.id, to });
}

export async function sendMessage(conversationId: unknown, input: unknown, actor: Session): Promise<ChatMessageDTO> {
  const { hid, conversation, membership } = await open(conversationId, actor);
  await enforceRate(`chat:send:${actor.userId}`, 30, MINUTE);
  const body = cleanText(object(input).body, "body", CHAT_MESSAGE_MAX);
  const people = await directory(hid);
  if (conversation.kind === "direct") {
    const other = (await membershipsOf(conversation.id)).find((m) => m.user_id !== actor.userId);
    if (!other || !canChat(people.get(other.user_id))) throw new BadRequestError("This person's account is no longer active");
  }
  const mine = membership ?? (await addMember(hid, conversation.id, actor.userId, "member"));
  const row = await withKeyLocks([`chat-send:${conversation.id}`], async () => {
    const saved = await teamMessagesRepo.create({ hospital_id: hid, conversation_id: conversation.id, sender_id: actor.userId, body });
    await teamConversationsRepo.update(conversation.id, { last_message_id: saved.id });
    return saved;
  });
  // Writing in a conversation means having seen it.
  await teamMembersRepo.update(mine.id, { last_read_message_id: row.id });
  await announceMessage(row);
  return toMessage(row, people);
}

export async function markConversationRead(conversationId: unknown, input: unknown, actor: Session): Promise<void> {
  const { hid, conversation, membership } = await open(conversationId, actor);
  await readLimit(actor);
  const upTo = Math.min(toId(object(input).messageId, "Message"), conversation.last_message_id);
  const mine = membership ?? (await addMember(hid, conversation.id, actor.userId, "member"));
  if (upTo > mine.last_read_message_id) await teamMembersRepo.update(mine.id, { last_read_message_id: upTo });
}

const changeLimit = (actor: Session) => enforceRate(`chat:create:${actor.userId}`, 30, 10 * MINUTE);

/** `{ userId }` opens the one-to-one chat with them; `{ name, memberIds }` creates a group. */
export async function createConversation(input: unknown, actor: Session): Promise<ChatConversationDTO> {
  const hid = await chatHospital(actor);
  await changeLimit(actor);
  const data = object(input);
  const people = await directory(hid);

  if (data.userId !== undefined) {
    const [other] = colleagues([data.userId], "userId", people, actor);
    if (!other) throw new BadRequestError("Pick someone other than yourself");
    const [low, high] = [actor.userId, other].sort((a, b) => a - b);
    const conversation = await byKey(`direct:${hid}:${low}:${high}`, { hospital_id: hid, kind: "direct", name: "", created_by: actor.userId });
    await addMember(hid, conversation.id, actor.userId, "member");
    await addMember(hid, conversation.id, other, "member");
    return one(conversation.id, actor);
  }

  const name = cleanText(data.name, "name", CHAT_GROUP_NAME_MAX);
  const ids = colleagues(data.memberIds, "memberIds", people, actor);
  if (!ids.length) throw new ValidationError([{ field: "memberIds", message: "Add at least one person to the group" }]);
  const conversation = await byKey(`group:${randomUUID()}`, { hospital_id: hid, kind: "group", name, created_by: actor.userId });
  await addMember(hid, conversation.id, actor.userId, "admin");
  for (const id of ids) await addMember(hid, conversation.id, id, "member");
  await audit(actor, "create", "team_group", conversation.id, { members: ids.length + 1 });
  publishChat({ hospitalId: hid, conversationId: conversation.id, messageId: null, to: new Set([actor.userId, ...ids]) });
  return one(conversation.id, actor);
}

/** A group admin renames the group (`name`), adds people (`add`) or removes them (`remove`). */
export async function updateGroup(conversationId: unknown, input: unknown, actor: Session): Promise<ChatConversationDTO> {
  const { hid, conversation, membership } = await open(conversationId, actor);
  if (conversation.kind !== "group") throw new BadRequestError("Only a group can be changed");
  if (membership?.role !== "admin") throw new ForbiddenError("Only a group admin can change the group");
  await changeLimit(actor);
  const data = object(input);
  const people = await directory(hid);
  const name = data.name === undefined ? null : cleanText(data.name, "name", CHAT_GROUP_NAME_MAX);
  const add = colleagues(data.add, "add", people, actor);
  // Removing yourself is "leave"; removing someone deactivated is allowed.
  const remove = idList(data.remove, "remove").filter((id) => id !== actor.userId);
  const current = await membershipsOf(conversation.id);
  if (new Set([...current.map((m) => m.user_id), ...add]).size > GROUP_MEMBERS_MAX) throw new BadRequestError(`A group can have at most ${GROUP_MEMBERS_MAX} people`);

  if (name) await teamConversationsRepo.update(conversation.id, { name });
  for (const m of current) if (remove.includes(m.user_id)) await teamMembersRepo.remove(m.id);
  // Someone added now sees what is written from now on, not the earlier history.
  for (const id of add) await addMember(hid, conversation.id, id, "member", conversation.last_message_id);
  await audit(actor, "update", "team_group", conversation.id, { renamed: !!name, added: add, removed: remove });
  publishChat({ hospitalId: hid, conversationId: conversation.id, messageId: null, to: new Set([...current.map((m) => m.user_id), ...add]) });
  return one(conversation.id, actor);
}

export async function leaveGroup(conversationId: unknown, actor: Session): Promise<void> {
  const { hid, conversation, membership } = await open(conversationId, actor);
  if (conversation.kind !== "group" || !membership) throw new BadRequestError("Only a group can be left");
  await withKeyLocks([`chat-leave:${conversation.id}`], async () => {
    await teamMembersRepo.remove(membership.id);
    const rest = (await membershipsOf(conversation.id)).sort((a, b) => a.id - b.id);
    // A group is never left without someone who can manage it.
    if (rest.length && !rest.some((m) => m.role === "admin")) await teamMembersRepo.update(rest[0].id, { role: "admin" });
    publishChat({ hospitalId: hid, conversationId: conversation.id, messageId: null, to: new Set([actor.userId, ...rest.map((m) => m.user_id)]) });
  });
  await audit(actor, "leave", "team_group", conversation.id);
}
