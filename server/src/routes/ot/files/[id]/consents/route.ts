import { type ApiRequest } from "@/http/web";
import { withRoute } from "@/http/handler";
import { readJson } from "@/http/query";
import { created } from "@/http/response";
import { parseId } from "@/http/crud";
import { requirePermission } from "@/auth/server";
import { requireOtSheets } from "@/auth/ot-sheets-access";
import { makeOtConsent } from "@/services/ot-files-service";

/** { template, language, includeEnglish } — make a consent from the master for this surgery. */
export const POST = withRoute(async (req: ApiRequest, ctx: { params: Promise<{ id: string }> }) => {
  await requireOtSheets("read");
  const session = await requirePermission("consents", "write");
  return created(await makeOtConsent(parseId((await ctx.params).id), await readJson(req), session));
});
