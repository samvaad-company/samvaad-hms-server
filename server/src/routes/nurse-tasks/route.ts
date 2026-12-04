/** Tasks doctors give to nurses. */
import { type ApiRequest } from "@/http/web";
import { withRoute } from "@/http/handler";
import { ok, created } from "@/http/response";
import { readJson } from "@/http/query";
import { requireSession } from "@/auth/server";
import { assignNurseTask, nurseTaskPage } from "@/services/nurse-tasks-service";

export const GET = withRoute(async () => ok(await nurseTaskPage(await requireSession())));
export const POST = withRoute(async (req: ApiRequest) => {
  const session = await requireSession();
  return created(await assignNurseTask(await readJson(req), session));
});
