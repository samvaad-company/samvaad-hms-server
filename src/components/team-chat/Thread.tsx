"use client";

/** One conversation: its messages and the box to write in. Message text is only ever rendered as text, never as HTML. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, Send, Users } from "lucide-react";
import { api, ApiClientError } from "@/lib/api/client";
import { useAuth } from "@/lib/auth-context";
import { CHAT_MESSAGE_MAX, type ChatConversationDTO, type ChatMessageDTO, type ChatMessagePageDTO } from "@/types/team-chat";
import { useTeamChat } from "./TeamChatProvider";

const time = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const failure = (err: unknown) => (err instanceof ApiClientError ? err.message : "Something went wrong. Try again.");

/** Add to what is shown, once each, oldest first. */
const merge = (a: ChatMessageDTO[], b: ChatMessageDTO[]) => [...new Map([...a, ...b].map((m) => [m.id, m])).values()].sort((x, y) => x.id - y.id);

export function Thread({ conversation, onBack, onManage }: { conversation: ChatConversationDTO; onBack: () => void; onManage: () => void }) {
  const { user } = useAuth();
  const { refresh, setViewing } = useTeamChat();
  const [messages, setMessages] = useState<ChatMessageDTO[] | null>(null);
  const [hasOlder, setHasOlder] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [visible, setVisible] = useState(true);
  const scroller = useRef<HTMLDivElement>(null);
  /** Follow new messages only while the reader is at the bottom. */
  const atBottom = useRef(true);
  const markedRead = useRef(0);
  const base = `/team-chat/conversations/${conversation.id}`;
  const newestKnown = conversation.lastMessage?.id ?? 0;
  const newestShown = messages?.[messages.length - 1]?.id ?? 0;

  useEffect(() => {
    setViewing(conversation.id);
    return () => setViewing(null);
  }, [conversation.id, setViewing]);

  useEffect(() => {
    const onVisible = () => setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  // The first page, then whatever is newer than what is shown.
  useEffect(() => {
    if (messages !== null && newestKnown <= newestShown) return;
    let cancelled = false;
    const load = async () => {
      try {
        if (messages === null) {
          const page = await api.get<ChatMessagePageDTO>(`${base}/messages`);
          if (cancelled) return;
          setMessages(page.messages);
          setHasOlder(page.hasMore);
        } else {
          const page = await api.get<ChatMessagePageDTO>(`${base}/messages`, newestShown ? { after: newestShown } : undefined);
          if (!cancelled) setMessages((old) => merge(old ?? [], page.messages));
        }
      } catch (err) {
        if (!cancelled) setError(failure(err));
      }
    };
    void load();
    return () => { cancelled = true; };
  }, [base, messages, newestKnown, newestShown]);

  // Read as far as what is on screen, while the tab is being looked at.
  useEffect(() => {
    if (!visible || !newestShown || conversation.unread === 0 || markedRead.current >= newestShown) return;
    markedRead.current = newestShown;
    void api.post(`${base}/read`, { messageId: newestShown }).then(refresh).catch(() => { markedRead.current = 0; });
  }, [base, visible, newestShown, conversation.unread, refresh]);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && atBottom.current) el.scrollTop = el.scrollHeight;
  }, [newestShown]);

  const loadOlder = useCallback(async () => {
    if (!messages?.length) return;
    try {
      const page = await api.get<ChatMessagePageDTO>(`${base}/messages`, { before: messages[0].id });
      atBottom.current = false;
      setMessages((old) => merge(page.messages, old ?? []));
      setHasOlder(page.hasMore);
    } catch (err) {
      setError(failure(err));
    }
  }, [base, messages]);

  async function send() {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setError("");
    try {
      const sent = await api.post<ChatMessageDTO>(`${base}/messages`, { body });
      atBottom.current = true;
      setDraft("");
      // Fetch rather than append: something written just before ours must not be skipped over.
      const page = await api.get<ChatMessagePageDTO>(`${base}/messages`, newestShown ? { after: newestShown } : undefined);
      setMessages((old) => merge(old ?? [], [...page.messages, sent]));
      void refresh();
    } catch (err) {
      setError(failure(err));
    } finally {
      setSending(false);
    }
  }

  const inactive = conversation.peer?.active === false;
  const subtitle = conversation.kind === "everyone" ? "Everyone in the hospital" : conversation.kind === "direct" ? conversation.peer?.role ?? "" : `${conversation.members.length} members`;

  return (
    <section aria-label={`Conversation: ${conversation.title}`} className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex items-center gap-2 border-b border-[color:var(--line)] px-4 py-3">
        <button type="button" onClick={onBack} aria-label="Back to conversations" className="cursor-pointer text-[color:var(--ink-soft)] md:hidden"><ChevronLeft size={20} /></button>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-medium text-[color:var(--ink)]">{conversation.title}</h2>
          <p className="truncate text-[12px] text-[color:var(--ink-soft)]">{subtitle}</p>
        </div>
        {conversation.kind === "group" && (
          <button type="button" onClick={onManage} className="flex cursor-pointer items-center gap-1 rounded-full border border-[color:var(--line)] px-3 py-1 text-[12px] text-[color:var(--ink)] hover:bg-[color:var(--subtle)]">
            <Users size={14} /> Group info
          </button>
        )}
      </header>

      <div
        ref={scroller}
        onScroll={(e) => { const el = e.currentTarget; atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }}
        className="min-h-0 flex-1 overflow-y-auto px-4 py-3"
      >
        {messages === null && !error && <p className="py-6 text-center text-[13px] text-[color:var(--ink-soft)]">Loading…</p>}
        {messages?.length === 0 && <p className="py-6 text-center text-[13px] text-[color:var(--ink-soft)]">No messages yet. Say hello.</p>}
        {hasOlder && <button type="button" onClick={loadOlder} className="mx-auto mb-3 block cursor-pointer text-[12px] text-[color:var(--brand)] hover:underline">Show older messages</button>}
        <ol className="flex flex-col gap-2">
          {(messages ?? []).map((m, i) => {
            const mine = m.senderId === user?.id;
            const newDay = i === 0 || day(m.createdAt) !== day(messages![i - 1].createdAt);
            return (
              <li key={m.id} className="flex flex-col">
                {newDay && <p className="my-2 text-center text-[11px] text-[color:var(--ink-soft)]">{day(m.createdAt)}</p>}
                <div className={`max-w-[min(75%,560px)] rounded-[12px] px-3 py-2 ${mine ? "self-end bg-[color:var(--brand)] text-white" : "self-start bg-[color:var(--subtle-2)] text-[color:var(--ink)]"}`}>
                  {!mine && conversation.kind !== "direct" && <p className="text-[11px] font-medium text-[color:var(--brand)]">{m.senderName}</p>}
                  <p className="whitespace-pre-wrap break-words text-[13.5px] leading-[19px] [overflow-wrap:anywhere]">{m.body}</p>
                  <p className={`text-right text-[10px] ${mine ? "text-white/75" : "text-[color:var(--ink-soft)]"}`}>{time(m.createdAt)}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      {error && <p role="alert" className="px-4 pb-1 text-[12px] text-[#e0001b]">{error}</p>}
      {inactive ? (
        <p className="border-t border-[color:var(--line)] px-4 py-3 text-[13px] text-[color:var(--ink-soft)]">This person&apos;s account is no longer active.</p>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); void send(); }} className="flex items-end gap-2 border-t border-[color:var(--line)] px-3 py-3">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }}
            maxLength={CHAT_MESSAGE_MAX}
            rows={Math.min(5, Math.max(1, draft.split("\n").length))}
            aria-label="Message"
            placeholder="Write a message…"
            className="min-w-0 flex-1 resize-none rounded-[10px] border border-[color:var(--line)] bg-[color:var(--surface)] px-3 py-2 text-[13.5px] text-[color:var(--ink)] focus:border-[color:var(--brand)] focus:outline-none"
          />
          <button type="submit" disabled={!draft.trim() || sending} aria-label="Send" className="flex h-[38px] w-[38px] shrink-0 cursor-pointer items-center justify-center rounded-full bg-[color:var(--brand)] text-white disabled:cursor-default disabled:opacity-50">
            <Send size={16} />
          </button>
        </form>
      )}
    </section>
  );
}
