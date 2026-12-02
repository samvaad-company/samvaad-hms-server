/**
 * Live delivery for the staff chat, inside this server process. Kept apart from the dashboard event bus on purpose: dashboard
 * listeners receive everything in their hospital, while a chat event may only reach the people in that conversation.
 * Events carry ids only, never message text.
 */
export interface ChatEvent {
  hospitalId: number;
  conversationId: number;
  messageId: number | null;
  /** The user ids to tell, or "all" for the hospital-wide channel. */
  to: ReadonlySet<number> | "all";
}

type Listener = (event: ChatEvent) => void;
const listeners = new Set<Listener>();
/** Messages already announced: one saved here is also reported by the database change feed. */
const announced = new Set<number>();

export function publishChat(event: ChatEvent): void {
  if (event.messageId != null) {
    if (announced.has(event.messageId)) return;
    announced.add(event.messageId);
    if (announced.size > 2000) announced.delete(announced.values().next().value!);
  }
  for (const l of [...listeners]) {
    try { l(event); } catch { /* one broken connection must not stop the others */ }
  }
}

export function subscribeChat(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const mayReceive = (e: ChatEvent, hospitalId: number, userId: number): boolean =>
  e.hospitalId === hospitalId && (e.to === "all" || e.to.has(userId));
