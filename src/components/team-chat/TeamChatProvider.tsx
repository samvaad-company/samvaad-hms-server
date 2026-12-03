"use client";

/**
 * The staff chat, on every screen: the person's conversations with unread counts, a live connection that says when something
 * changed (ids only; the content is then fetched through the checked routes), and the pop-up for a message that arrives.
 * A slow poll covers a dropped connection, or a message saved by another API process.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { MessageSquare, X } from "lucide-react";
import { api, ApiClientError } from "@/lib/api/client";
import { useAuth } from "@/lib/auth-context";
import { tw } from "@/lib/design-system";
import { hasStaffChat, type ChatConversationDTO } from "@/types/team-chat";

const POLL_MS = 30_000;
const TOAST_MS = 8_000;

interface Toast { id: number; conversationId: number; text: string }

interface TeamChatValue {
  /** Whether this person has the staff chat at all (a hospital employee). */
  enabled: boolean;
  conversations: ChatConversationDTO[];
  loaded: boolean;
  error: string;
  unread: number;
  refresh: () => Promise<void>;
  /** The conversation open on screen, so its messages don't also pop up. */
  setViewing: (conversationId: number | null) => void;
}

const TeamChatContext = createContext<TeamChatValue>({ enabled: false, conversations: [], loaded: false, error: "", unread: 0, refresh: async () => {}, setViewing: () => {} });
export const useTeamChat = () => useContext(TeamChatContext);

export function TeamChatProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user && hasStaffChat(user) ? user.id : null;
  // Keyed by person: signing in as someone else starts empty.
  return <ChatState key={userId ?? "none"} userId={userId}>{children}</ChatState>;
}

function ChatState({ userId, children }: { userId: number | null; children: ReactNode }) {
  const [conversations, setConversations] = useState<ChatConversationDTO[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [toasts, setToasts] = useState<Toast[]>([]);
  /** The newest message id already seen per conversation; null until the first load (which announces nothing). */
  const seen = useRef<Map<number, number> | null>(null);
  const viewing = useRef<number | null>(null);
  const running = useRef(false);
  const again = useRef(false);

  const refresh = useCallback(async () => {
    if (userId === null) return;
    // One request at a time; changes that arrive meanwhile are picked up by one more.
    if (running.current) { again.current = true; return; }
    running.current = true;
    try {
      do {
        again.current = false;
        const list = await api.get<ChatConversationDTO[]>("/team-chat/conversations");
        const before = seen.current;
        if (before) {
          const fresh = list.filter((c) => c.lastMessage && c.unread > 0 && c.lastMessage.senderId !== userId && c.lastMessage.id > (before.get(c.id) ?? 0)
            && !(viewing.current === c.id && document.visibilityState === "visible"));
          // Who wrote, not what they wrote: screens at a desk or a nurse station are seen by others.
          if (fresh.length) setToasts((old) => [...old, ...fresh.map((c) => ({
            id: c.lastMessage!.id, conversationId: c.id,
            text: c.kind === "direct" ? `${c.lastMessage!.senderName} sent you a message` : `${c.lastMessage!.senderName} wrote in ${c.title}`,
          }))].slice(-3));
        }
        seen.current = new Map(list.map((c) => [c.id, c.lastMessage?.id ?? 0]));
        setConversations(list);
        setLoaded(true);
        setError("");
      } while (again.current);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Couldn't load your messages");
    } finally {
      running.current = false;
    }
  }, [userId]);

  useEffect(() => {
    if (userId === null) return;
    let es: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const open = () => {
      if (stopped || typeof EventSource === "undefined") return;
      es = new EventSource("/api/team-chat/stream");
      es.addEventListener("ready", () => { void refresh(); });
      es.addEventListener("chat", () => { void refresh(); });
      es.onerror = () => {
        // CLOSED: the browser gave up (the server said no); try again later.
        if (es?.readyState === EventSource.CLOSED) { es.close(); retry = setTimeout(open, 60_000); }
      };
    };
    const first = setTimeout(() => { void refresh(); open(); }, 0);
    const poll = setInterval(() => { void refresh(); }, POLL_MS);
    const onVisible = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearTimeout(first);
      clearTimeout(retry);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      es?.close();
    };
  }, [userId, refresh]);

  const setViewing = useCallback((id: number | null) => {
    viewing.current = id;
    if (id !== null) setToasts((old) => old.filter((t) => t.conversationId !== id));
  }, []);
  const dismiss = useCallback((id: number) => setToasts((old) => old.filter((t) => t.id !== id)), []);

  const unread = conversations.reduce((n, c) => n + c.unread, 0);
  const value = useMemo(() => ({ enabled: userId !== null, conversations, loaded, error, unread, refresh, setViewing }), [userId, conversations, loaded, error, unread, refresh, setViewing]);

  return (
    <TeamChatContext.Provider value={value}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed bottom-5 right-5 z-[80] flex w-[320px] max-w-[calc(100vw-40px)] flex-col gap-2">
        {toasts.map((t) => <ChatToast key={t.id} toast={t} onDone={dismiss} />)}
      </div>
    </TeamChatContext.Provider>
  );
}

function ChatToast({ toast, onDone }: { toast: Toast; onDone: (id: number) => void }) {
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    const t = setTimeout(() => onDone(toast.id), TOAST_MS);
    return () => clearTimeout(t);
  }, [toast.id, onDone]);
  return (
    <div role="status" className={`${tw.surface.card} ${tw.radius.card} pointer-events-auto flex items-start gap-3 border-l-[3px] border-l-[color:var(--brand)] p-[12px] shadow-lg`}>
      <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[8px] bg-[color:var(--brand-soft)] text-[color:var(--brand)]"><MessageSquare size={16} strokeWidth={1.8} /></span>
      <div className="min-w-0 flex-1">
        <p className="break-words text-[13px] text-[color:var(--ink)]">{toast.text}</p>
        <button
          type="button"
          onClick={() => {
            onDone(toast.id);
            const href = `/messages?c=${toast.conversationId}`;
            if (pathname === "/messages") router.replace(href); else router.push(href);
          }}
          className="mt-1 cursor-pointer text-[12px] font-medium text-[color:var(--brand)] hover:underline"
        >
          Open →
        </button>
      </div>
      <button type="button" aria-label="Dismiss" onClick={() => onDone(toast.id)} className="cursor-pointer text-[color:var(--ink-soft)] hover:text-[color:var(--ink)]"><X size={14} /></button>
    </div>
  );
}
