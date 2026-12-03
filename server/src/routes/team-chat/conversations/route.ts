/** The caller's conversations with unread counts; POST { userId } opens a one-to-one chat, { name, memberIds } creates a group. */
import { type ApiRequest } from "@/http/web";
import { withRoute } from "@/http/handler";
import { created, ok } from "@/http/response";
import { requireSession } from "@/auth/server";
import { noStore, readChatBody } from "@/http/chat-body";
import { createConversation, listConversations } from "@/services/team-chat-service";

export const GET = withRoute(async () => noStore(ok(await listConversations(await requireSession()))));
export const POST = withRoute(async (req: ApiRequest) => {
  const session = await requireSession();
  return noStore(created(await createConversation(await readChatBody(req), session)));
});
