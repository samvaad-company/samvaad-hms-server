import { rootRoute } from "@/http/root";
import { ok } from "@/http/response";
import { overview } from "@/services/root-hospitals-service";

export const GET = rootRoute(async () => ok(await overview()));
