import { type ApiRequest } from "@/http/web";
import { withRoute } from "@/http/handler";
import { readJson } from "@/http/query";
import { ok } from "@/http/response";
import { parseId } from "@/http/crud";
import { requirePermission } from "@/auth/server";
import { getDischargeSummary, saveDischargeSummary } from "@/services/discharge-summary-service";
import { noStore } from "@/http/chat-body";

type Ctx = { params: Promise<{ id: string }> };

export const GET = withRoute(async (_req: ApiRequest, ctx: Ctx) =>
  noStore(ok(await getDischargeSummary(parseId((await ctx.params).id), await requirePermission("ipd", "read")))));

// "read" here: who may write is decided by role inside the service (doctors and the Super Admin only).
export const PUT = withRoute(async (req: ApiRequest, ctx: Ctx) => {
  const session = await requirePermission("ipd", "read");
  return noStore(ok(await saveDischargeSummary(parseId((await ctx.params).id), await readJson(req), session)));
});
