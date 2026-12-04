import { type ApiRequest } from "@/http/web";
import { withRoute } from "@/http/handler";
import { ok } from "@/http/response";
import { readJson } from "@/http/query";
import { parseId } from "@/http/crud";
import { requireSession } from "@/auth/server";
import { completeNurseTask, removeNurseTask } from "@/services/nurse-tasks-service";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = withRoute(async (req: ApiRequest, ctx: Ctx) => {
  const session = await requireSession();
  return ok(await completeNurseTask(parseId((await ctx.params).id), await readJson(req), session));
});
export const DELETE = withRoute(async (_req: ApiRequest, ctx: Ctx) => {
  await removeNurseTask(parseId((await ctx.params).id), await requireSession());
  return ok({ removed: true });
});
