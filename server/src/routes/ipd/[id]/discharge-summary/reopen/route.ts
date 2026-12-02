import { type ApiRequest } from "@/http/web";
import { withRoute } from "@/http/handler";
import { ok } from "@/http/response";
import { parseId } from "@/http/crud";
import { requirePermission } from "@/auth/server";
import { reopenDischargeSummary } from "@/services/discharge-summary-service";

export const POST = withRoute(async (_req: ApiRequest, ctx: { params: Promise<{ id: string }> }) => {
  const session = await requirePermission("ipd", "read");
  return ok(await reopenDischargeSummary(parseId((await ctx.params).id), session));
});
