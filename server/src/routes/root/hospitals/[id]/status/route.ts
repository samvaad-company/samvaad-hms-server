import { rootRoute } from "@/http/root";
import { parseId } from "@/http/crud";
import { readJson } from "@/http/query";
import { ok } from "@/http/response";
import { setHospitalStatus } from "@/services/root-hospitals-service";

export const POST = rootRoute(async (req, ctx, root) => ok(await setHospitalStatus(parseId((await ctx.params).id), await readJson(req), root)));
