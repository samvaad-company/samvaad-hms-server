import { rootRoute } from "@/http/root";
import { ok } from "@/http/response";
import { billingBoard } from "@/services/root-hospitals-service";

/** ?window=30 — hospitals whose subscription ends within that many days (and those already past it), plus paid / pending / overdue totals. */
export const GET = rootRoute(async (req) => ok(await billingBoard(new URL(req.url).searchParams.get("window"))));
