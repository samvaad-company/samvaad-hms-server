"use client";

/** Starting a chat, creating a group, and looking after a group. */
import { useState } from "react";
import { Modal } from "@/components/shared/Modal";
import { api, ApiClientError } from "@/lib/api/client";
import { useItem } from "@/lib/api/hooks";
import { useAuth } from "@/lib/auth-context";
import { CHAT_GROUP_NAME_MAX, type ChatConversationDTO, type ChatPersonDTO } from "@/types/team-chat";

const failure = (err: unknown) => (err instanceof ApiClientError ? err.message : "Something went wrong. Try again.");
const field = "w-full rounded-[10px] border border-[color:var(--line)] bg-[color:var(--surface)] px-3 py-2 text-[13.5px] text-[color:var(--ink)] focus:border-[color:var(--brand)] focus:outline-none";
const primary = "cursor-pointer rounded-full bg-[color:var(--brand)] px-4 py-2 text-[13px] text-white disabled:cursor-default disabled:opacity-50";

function PeopleList({ people, onPick, selected }: { people: ChatPersonDTO[]; onPick: (p: ChatPersonDTO) => void; selected?: Set<number> }) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = people.filter((p) => !q || p.name.toLowerCase().includes(q) || p.role.toLowerCase().includes(q));
  return (
    <div className="flex flex-col gap-2">
      <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name or role" aria-label="Search people" className={field} />
      <ul className="max-h-[320px] overflow-y-auto rounded-[10px] border border-[color:var(--line)]">
        {shown.length === 0 && <li className="px-3 py-6 text-center text-[13px] text-[color:var(--ink-soft)]">Nobody found.</li>}
        {shown.map((p) => (
          <li key={p.id} className="border-b border-[color:var(--subtle-2)] last:border-b-0">
            <button type="button" onClick={() => onPick(p)} aria-pressed={selected ? selected.has(p.id) : undefined} className="flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-left hover:bg-[color:var(--subtle)]">
              {selected && <input type="checkbox" readOnly tabIndex={-1} checked={selected.has(p.id)} className="pointer-events-none" />}
              <span className="min-w-0 flex-1 truncate text-[13.5px] text-[color:var(--ink)]">{p.name}</span>
              <span className="shrink-0 text-[12px] text-[color:var(--ink-soft)]">{p.role}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function NewChatDialog({ onClose, onOpened }: { onClose: () => void; onOpened: (c: ChatConversationDTO) => void }) {
  const { item: people } = useItem<ChatPersonDTO[]>("/team-chat/people");
  const [error, setError] = useState("");
  return (
    <Modal open onClose={onClose} title="New chat" width={460}>
      <PeopleList people={people ?? []} onPick={(p) => { api.post<ChatConversationDTO>("/team-chat/conversations", { userId: p.id }).then(onOpened).catch((e) => setError(failure(e))); }} />
      {error && <p role="alert" className="mt-2 text-[12px] text-[#e0001b]">{error}</p>}
    </Modal>
  );
}

const toggled = (set: Set<number>, id: number) => { const next = new Set(set); if (!next.delete(id)) next.add(id); return next; };

export function NewGroupDialog({ onClose, onOpened }: { onClose: () => void; onOpened: (c: ChatConversationDTO) => void }) {
  const { item: people } = useItem<ChatPersonDTO[]>("/team-chat/people");
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function create() {
    setBusy(true);
    try {
      onOpened(await api.post<ChatConversationDTO>("/team-chat/conversations", { name, memberIds: [...picked] }));
    } catch (e) {
      setError(failure(e));
      setBusy(false);
    }
  }
  return (
    <Modal open onClose={onClose} title="New group" width={460}
      footer={<button type="button" className={primary} disabled={busy || !name.trim() || picked.size === 0} onClick={create}>Create group{picked.size ? ` (${picked.size + 1})` : ""}</button>}>
      <div className="flex flex-col gap-3">
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={CHAT_GROUP_NAME_MAX} placeholder="Group name" aria-label="Group name" className={field} />
        <PeopleList people={people ?? []} selected={picked} onPick={(p) => setPicked((s) => toggled(s, p.id))} />
        {error && <p role="alert" className="text-[12px] text-[#e0001b]">{error}</p>}
      </div>
    </Modal>
  );
}

export function GroupDialog({ conversation, onClose, onChanged, onLeft }: { conversation: ChatConversationDTO; onClose: () => void; onChanged: () => void; onLeft: () => void }) {
  const { user } = useAuth();
  const { item: people } = useItem<ChatPersonDTO[]>(conversation.canManage ? "/team-chat/people" : null);
  const [name, setName] = useState(conversation.title);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const members = new Set(conversation.members.map((m) => m.id));
  const path = `/team-chat/conversations/${conversation.id}`;
  const change = (body: { name?: string; add?: number[]; remove?: number[] }) => {
    setError("");
    api.patch(path, body).then(onChanged).catch((e) => setError(failure(e)));
  };
  return (
    <Modal open onClose={onClose} title="Group info" width={460}
      footer={<button type="button" className="cursor-pointer rounded-full border border-[#e0001b] px-4 py-2 text-[13px] text-[#e0001b]" onClick={() => { api.del(`${path}/members`).then(onLeft).catch((e) => setError(failure(e))); }}>Leave group</button>}>
      <div className="flex flex-col gap-3">
        {conversation.canManage && (
          <div className="flex gap-2">
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={CHAT_GROUP_NAME_MAX} aria-label="Group name" className={field} />
            <button type="button" className={primary} disabled={!name.trim() || name.trim() === conversation.title} onClick={() => change({ name })}>Rename</button>
          </div>
        )}
        <ul className="rounded-[10px] border border-[color:var(--line)]">
          {conversation.members.map((m) => (
            <li key={m.id} className="flex items-center gap-3 border-b border-[color:var(--subtle-2)] px-3 py-2 last:border-b-0">
              <span className="min-w-0 flex-1 truncate text-[13.5px] text-[color:var(--ink)]">{m.name}{m.id === user?.id && " (you)"}</span>
              <span className="shrink-0 text-[12px] text-[color:var(--ink-soft)]">{m.admin ? "Group admin" : m.role}</span>
              {conversation.canManage && m.id !== user?.id && <button type="button" onClick={() => change({ remove: [m.id] })} className="cursor-pointer text-[12px] text-[#e0001b] hover:underline">Remove</button>}
            </li>
          ))}
        </ul>
        {conversation.canManage && (
          adding
            ? <PeopleList people={(people ?? []).filter((p) => !members.has(p.id))} onPick={(p) => change({ add: [p.id] })} />
            : <button type="button" onClick={() => setAdding(true)} className="cursor-pointer self-start text-[13px] text-[color:var(--brand)] hover:underline">Add people</button>
        )}
        {error && <p role="alert" className="text-[12px] text-[#e0001b]">{error}</p>}
      </div>
    </Modal>
  );
}
