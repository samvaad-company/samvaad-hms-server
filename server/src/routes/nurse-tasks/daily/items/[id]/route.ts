import { type ApiRequest } from "@/http/web";
import { withRoute } from "@/http/handler";
import { ok } from "@/http/response";
import { parseId } from "@/http/crud";
import { requireSession } from "@/auth/server";
import { removeDailyItem } from "@/services/nurse-tasks-service";

export const DELETE = withRoute(async (_req: ApiRequest, ctx: { params: Promise<{ id: string }> }) => {
  await removeDailyItem(parseId((await ctx.params).id), await requireSession());
  return ok({ removed: true });
});
