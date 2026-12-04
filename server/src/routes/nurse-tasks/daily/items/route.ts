import { type ApiRequest } from "@/http/web";
import { withRoute } from "@/http/handler";
import { created } from "@/http/response";
import { readJson } from "@/http/query";
import { requireSession } from "@/auth/server";
import { addDailyItem } from "@/services/nurse-tasks-service";

export const POST = withRoute(async (req: ApiRequest) => {
  const session = await requireSession();
  return created(await addDailyItem(await readJson(req), session));
});
