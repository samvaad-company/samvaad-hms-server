/** The daily checklist: the board for a date (GET), and a nurse ticking their own item (POST). */
import { type ApiRequest } from "@/http/web";
import { withRoute } from "@/http/handler";
import { ok } from "@/http/response";
import { readJson } from "@/http/query";
import { requireSession } from "@/auth/server";
import { dailyBoard, tickDailyItem } from "@/services/nurse-tasks-service";

export const GET = withRoute(async (req: ApiRequest) => ok(await dailyBoard(new URL(req.url).searchParams.get("date"), await requireSession())));
export const POST = withRoute(async (req: ApiRequest) => {
  const session = await requireSession();
  return ok(await tickDailyItem(await readJson(req), session));
});
