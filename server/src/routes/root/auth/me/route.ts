import { rootRoute } from "@/http/root";
import { ok } from "@/http/response";
import { getRootAdmin } from "@/services/root-auth-service";

export const GET = rootRoute(async (_req, _ctx, root) => ok(await getRootAdmin(root)));
