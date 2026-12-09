import { rootRoute } from "@/http/root";
import { parseId } from "@/http/crud";
import { ok } from "@/http/response";
import { hospitalDetail } from "@/services/root-hospitals-service";

export const GET = rootRoute(async (_req, ctx) => ok(await hospitalDetail(parseId((await ctx.params).id))));
