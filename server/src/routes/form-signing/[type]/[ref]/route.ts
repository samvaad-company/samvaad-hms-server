/** Signatures and stamps placed on one form: type is "claim" (ref = admission id, ?formKey=) or "preauth" (ref = form id). */
import { type ApiRequest } from "@/http/web";
import { withRoute } from "@/http/handler";
import { readJson } from "@/http/query";
import { ok } from "@/http/response";
import { parseId } from "@/http/crud";
import { requireSession } from "@/auth/server";
import { getSigning, saveSigning } from "@/services/form-signing-service";

type Ctx = { params: Promise<{ type: string; ref: string }> };
const formKey = (req: ApiRequest) => new URL(req.url, "http://localhost").searchParams.get("formKey");

export const GET = withRoute(async (req: ApiRequest, ctx: Ctx) => {
  const { type, ref } = await ctx.params;
  return ok(await getSigning(type, parseId(ref), formKey(req), await requireSession()));
});
export const PUT = withRoute(async (req: ApiRequest, ctx: Ctx) => {
  const { type, ref } = await ctx.params;
  return ok(await saveSigning(type, parseId(ref), formKey(req), await readJson(req), await requireSession()));
});
