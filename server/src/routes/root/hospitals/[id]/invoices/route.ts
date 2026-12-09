import { rootRoute } from "@/http/root";
import { parseId } from "@/http/crud";
import { readJson } from "@/http/query";
import { created } from "@/http/response";
import { addInvoice } from "@/services/root-billing-service";

export const POST = rootRoute(async (req, ctx, root) => created(await addInvoice(parseId((await ctx.params).id), await readJson(req), root)));
