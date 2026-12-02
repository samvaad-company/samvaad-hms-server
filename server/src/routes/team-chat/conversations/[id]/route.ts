/** PATCH { name?, add?, remove? } — a group admin changes the group. */
import { type ApiRequest } from "@/http/web";
import { withRoute } from "@/http/handler";
import { ok } from "@/http/response";
import { requireSession } from "@/auth/server";
import { noStore, readChatBody } from "@/http/chat-body";
import { updateGroup } from "@/services/team-chat-service";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = withRoute<Ctx>(async (req: ApiRequest, ctx) => {
  const session = await requireSession();
  return noStore(ok(await updateGroup((await ctx.params).id, await readChatBody(req), session)));
});
