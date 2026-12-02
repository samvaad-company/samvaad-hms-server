import { type ApiRequest, ApiResponse } from "@/http/web";
import { withRoute } from "@/http/handler";
import { requireSession } from "@/auth/server";
import { hospitalIsOpen } from "@/auth/tenant-gate";
import { mayReceive, subscribeChat } from "@/lib/chat-bus";
import { enforceRate } from "@/lib/rate-limit";
import { chatHospital } from "@/services/team-chat-service";

const HEARTBEAT_MS = 20_000;
/** The stream ends on its own after this; the browser reconnects, which signs it in again. */
const MAX_LIFETIME_MS = 25 * 60_000;

/**
 * Server-Sent Events for the staff chat: `event: chat` with { conversationId, messageId } whenever something changes in a
 * conversation the caller is in. No message text travels on the stream; the client asks for it through the checked routes.
 */
export const GET = withRoute(async (req: ApiRequest) => {
  const session = await requireSession();
  const hospitalId = await chatHospital(session);
  await enforceRate(`chat:stream:${session.userId}`, 60, 60_000);
  const encoder = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const send = (chunk: string) => {
        if (closed) return;
        try { controller.enqueue(encoder.encode(chunk)); } catch { cleanup(); }
      };
      const off = subscribeChat((e) => {
        if (mayReceive(e, hospitalId, session.userId)) send(`event: chat\ndata: ${JSON.stringify({ conversationId: e.conversationId, messageId: e.messageId })}\n\n`);
      });
      // Each beat checks the hospital is still open and the account still active.
      const beat = setInterval(() => {
        void Promise.all([hospitalIsOpen(hospitalId), chatHospital(session)])
          .then(([isOpen]) => (isOpen ? send(": ping\n\n") : cleanup()))
          .catch(() => cleanup());
      }, HEARTBEAT_MS);
      const lifetime = setTimeout(() => cleanup(), MAX_LIFETIME_MS);
      cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(beat);
        clearTimeout(lifetime);
        off();
        try { controller.close(); } catch { /* already closed */ }
      };
      req.signal.addEventListener("abort", () => cleanup());
      send(`retry: 5000\n\nevent: ready\ndata: {}\n\n`);
    },
    cancel() { cleanup(); },
  });

  return new ApiResponse(stream, {
    status: 200,
    headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", connection: "keep-alive", "x-accel-buffering": "no" },
  });
});
