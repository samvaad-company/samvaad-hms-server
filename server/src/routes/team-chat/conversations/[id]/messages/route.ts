/** A conversation's messages (?before= older, ?after= newer); POST { body } sends one. */
import { type ApiRequest } from "@/http/web";
import { withRoute } from "@/http/handler";
import { created, ok } from "@/http/response";
import { requireSession } from "@/auth/server";
import { noStore, readChatBody } from "@/http/chat-body";
import { listMessages, sendMessage } from "@/services/team-chat-service";

type Ctx = { params: Promise<{ id: string }> };

export const GET = withRoute<Ctx>(async (req: ApiRequest, ctx) => {
  const session = await requireSession();
  const query = new URL(req.url).searchParams;
  return noStore(ok(await listMessages((await ctx.params).id, { before: query.get("before"), after: query.get("after") }, session)));
});

export const POST = withRoute<Ctx>(async (req: ApiRequest, ctx) => {
  const session = await requireSession();
  return noStore(created(await sendMessage((await ctx.params).id, await readChatBody(req), session)));
});
