"use client";

/** Messages — the staff chat: the hospital-wide channel, one-to-one chats and groups. */
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Globe, MessageSquare, SquarePen, User, Users } from "lucide-react";
import { useTeamChat } from "@/components/team-chat/TeamChatProvider";
import { Thread } from "@/components/team-chat/Thread";
import { GroupDialog, NewChatDialog, NewGroupDialog } from "@/components/team-chat/ChatDialogs";
import type { ChatConversationDTO } from "@/types/team-chat";

const ICON = { everyone: Globe, direct: User, group: Users } as const;

function when(iso: string): string {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function Messages() {
  const router = useRouter();
  const { enabled, conversations, loaded, error, refresh } = useTeamChat();
  const selectedId = Number(useSearchParams().get("c")) || null;
  const [dialog, setDialog] = useState<"chat" | "group" | "info" | null>(null);
  const selected = conversations.find((c) => c.id === selectedId) ?? null;

  const select = (id: number | null) => router.replace(id ? `/messages?c=${id}` : "/messages");
  const opened = async (c: ChatConversationDTO) => {
    setDialog(null);
    await refresh();
    select(c.id);
  };

  if (!enabled) return <p className="p-8 text-[13px] text-[color:var(--ink-soft)]">Messages are for hospital staff accounts.</p>;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 px-3 pb-3 pt-4 sm:px-[30px]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-medium leading-[28px] text-[color:var(--ink)] sm:text-[24px]">Messages</h1>
          <p className="text-[13px] font-light text-[color:var(--ink-soft)]">Chat with a colleague, a group, or everyone in the hospital.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setDialog("chat")} className="flex cursor-pointer items-center gap-1 rounded-full bg-[color:var(--brand)] px-4 py-[6px] text-[13px] text-white"><SquarePen size={15} /> New chat</button>
          <button type="button" onClick={() => setDialog("group")} className="flex cursor-pointer items-center gap-1 rounded-full bg-[color:var(--surface)] px-4 py-[6px] text-[13px] text-[color:var(--ink)]"><Users size={15} /> New group</button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden rounded-[14px] border border-[color:var(--line)] bg-[color:var(--surface)]">
        <nav aria-label="Conversations" className={`min-h-0 w-full shrink-0 overflow-y-auto border-r border-[color:var(--line)] md:w-[300px] ${selected ? "max-md:hidden" : ""}`}>
          {!loaded && <p className="px-4 py-6 text-[13px] text-[color:var(--ink-soft)]">{error || "Loading…"}</p>}
          <ul>
            {conversations.map((c) => {
              const Icon = ICON[c.kind];
              return (
                <li key={c.id}>
                  <button type="button" onClick={() => select(c.id)} aria-current={c.id === selectedId} className={`flex w-full cursor-pointer items-center gap-3 border-b border-[color:var(--subtle-2)] px-3 py-[10px] text-left hover:bg-[color:var(--subtle)] ${c.id === selectedId ? "bg-[color:var(--brand-soft)]" : ""}`}>
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[color:var(--brand-ring)] text-[color:var(--brand)]"><Icon size={17} strokeWidth={1.6} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className={`truncate text-[13.5px] text-[color:var(--ink)] ${c.unread ? "font-semibold" : ""}`}>{c.title}</span>
                        {c.lastMessage && <span className="shrink-0 text-[11px] text-[color:var(--ink-soft)]">{when(c.lastMessage.createdAt)}</span>}
                      </span>
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate text-[12px] text-[color:var(--ink-soft)]">
                          {c.lastMessage ? `${c.kind === "direct" ? "" : `${c.lastMessage.senderName}: `}${c.lastMessage.body}` : "No messages yet"}
                        </span>
                        {c.unread > 0 && <span aria-label={`${c.unread} unread`} className="flex h-[17px] min-w-[17px] shrink-0 items-center justify-center rounded-full bg-[#e5484d] px-1 text-[10px] font-semibold text-white">{c.unread > 99 ? "99+" : c.unread}</span>}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        {selected ? (
          // Keyed so each conversation starts with its own messages and draft.
          <Thread key={selected.id} conversation={selected} onBack={() => select(null)} onManage={() => setDialog("info")} />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-[color:var(--ink-soft)] max-md:hidden">
            <MessageSquare size={28} strokeWidth={1.4} />
            <p className="text-[13px]">Pick a conversation, or start a new one.</p>
          </div>
        )}
      </div>

      {dialog === "chat" && <NewChatDialog onClose={() => setDialog(null)} onOpened={opened} />}
      {dialog === "group" && <NewGroupDialog onClose={() => setDialog(null)} onOpened={opened} />}
      {dialog === "info" && selected?.kind === "group" && (
        <GroupDialog conversation={selected} onClose={() => setDialog(null)} onChanged={() => void refresh()} onLeft={() => { setDialog(null); select(null); void refresh(); }} />
      )}
    </div>
  );
}

export default function MessagesPage() {
  // useSearchParams needs a Suspense boundary above it.
  return (
    <Suspense fallback={null}>
      <Messages />
    </Suspense>
  );
}
