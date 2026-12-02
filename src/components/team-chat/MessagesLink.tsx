"use client";

/** The messages button in the top bar, with the unread count. On every screen. */
import Link from "next/link";
import { MessagesSquare } from "lucide-react";
import { useTeamChat } from "./TeamChatProvider";

export function MessagesLink() {
  const { enabled, unread } = useTeamChat();
  if (!enabled) return null;
  return (
    <>
      <Link href="/messages" aria-label={unread ? `Messages, ${unread} unread` : "Messages"} title="Messages" className="relative flex items-center text-[color:var(--ink)] hover:text-[color:var(--brand)]">
        <MessagesSquare size={18} strokeWidth={1.5} />
        {unread > 0 && <span className="absolute -right-[6px] -top-[6px] flex h-[15px] min-w-[15px] items-center justify-center rounded-full bg-[#e5484d] px-[3px] text-[10px] font-semibold leading-none text-white" data-testid="messages-count">{unread > 9 ? "9+" : unread}</span>}
      </Link>
      <div className="h-[14px] w-px bg-[color:var(--line)]" />
    </>
  );
}
