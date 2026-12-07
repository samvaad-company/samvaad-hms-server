import { type ApiRequest } from "@/http/web";
import { withRoute } from "@/http/handler";
import { readJson } from "@/http/query";
import { ok, noContent } from "@/http/response";
import { parseId } from "@/http/crud";
import { requireOtSheets } from "@/auth/ot-sheets-access";
import { deleteOtFile, getOtFile, saveEntries, updateOtHeader } from "@/services/ot-files-service";

type Ctx = { params: Promise<{ id: string }> };

export const GET = withRoute(async (_req: ApiRequest, ctx: Ctx) => {
  const session = await requireOtSheets("read");
  return ok(await getOtFile(parseId((await ctx.params).id), session));
});

/** { entries: {…} } saves boxes on the sheets; anything else changes the case details. */
export const PATCH = withRoute(async (req: ApiRequest, ctx: Ctx) => {
  const session = await requireOtSheets("write");
  const id = parseId((await ctx.params).id);
  const body = (await readJson(req)) as Record<string, unknown>;
  return ok("entries" in body ? await saveEntries(id, body, session) : await updateOtHeader(id, body, session));
});

export const DELETE = withRoute(async (_req: ApiRequest, ctx: Ctx) => {
  const session = await requireOtSheets("write");
  await deleteOtFile(parseId((await ctx.params).id), session);
  return noContent();
});
