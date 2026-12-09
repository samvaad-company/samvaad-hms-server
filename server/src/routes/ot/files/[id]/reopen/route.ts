import { type ApiRequest } from "@/http/web";
import { withRoute } from "@/http/handler";
import { readJson } from "@/http/query";
import { ok } from "@/http/response";
import { parseId } from "@/http/crud";
import { requireOtSheets } from "@/auth/ot-sheets-access";
import { reopenSheet } from "@/services/ot-files-service";

/** { signoff, reason } — take a signature back. */
export const POST = withRoute(async (req: ApiRequest, ctx: { params: Promise<{ id: string }> }) => {
  const session = await requireOtSheets("add");
  return ok(await reopenSheet(parseId((await ctx.params).id), await readJson(req), session));
});
