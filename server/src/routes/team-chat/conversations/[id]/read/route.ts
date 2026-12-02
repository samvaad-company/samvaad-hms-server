/** POST { messageId } — the caller has read the conversation up to that message. */
import { type ApiRequest } from "@/http/web";
import { withRoute } from "@/http/handler";
import { noContent } from "@/http/response";
import { requireSession } from "@/auth/server";
import { readChatBody } from "@/http/chat-body";
import { markConversationRead } from "@/services/team-chat-service";

type Ctx = { params: Promise<{ id: string }> };

export const POST = withRoute<Ctx>(async (req: ApiRequest, ctx) => {
  const session = await requireSession();
  await markConversationRead((await ctx.params).id, await readChatBody(req), session);
  return noContent();
});
