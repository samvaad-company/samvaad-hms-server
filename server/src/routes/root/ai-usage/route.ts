import { rootRoute } from "@/http/root";
import { ok } from "@/http/response";
import { aiUsageReport } from "@/services/root-ai-service";

/** ?month=2026-07 — AI tokens and rupee cost for every hospital that month (default: this month). */
export const GET = rootRoute(async (req) => ok(await aiUsageReport(new URL(req.url).searchParams.get("month"))));
