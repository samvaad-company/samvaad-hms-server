/** DELETE — leave a group. */
import { type ApiRequest } from "@/http/web";
import { withRoute } from "@/http/handler";
import { noContent } from "@/http/response";
import { requireSession } from "@/auth/server";
import { leaveGroup } from "@/services/team-chat-service";

type Ctx = { params: Promise<{ id: string }> };

export const DELETE = withRoute<Ctx>(async (_req: ApiRequest, ctx) => {
  const session = await requireSession();
  await leaveGroup((await ctx.params).id, session);
  return noContent();
});
