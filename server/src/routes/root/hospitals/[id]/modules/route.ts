import { rootRoute } from "@/http/root";
import { parseId } from "@/http/crud";
import { readJson } from "@/http/query";
import { ok } from "@/http/response";
import { setHospitalModules } from "@/services/root-hospitals-service";

export const PUT = rootRoute(async (req, ctx, root) => ok(await setHospitalModules(parseId((await ctx.params).id), await readJson(req), root)));
