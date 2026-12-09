import { rootRoute } from "@/http/root";
import { ok } from "@/http/response";
import { listRootAudit } from "@/services/root-audit-service";

/** ?hospitalId=&page=&pageSize= — what root admins have changed, newest first. */
export const GET = rootRoute(async (req) => {
  const q = new URL(req.url).searchParams;
  return ok(await listRootAudit({ hospitalId: Number(q.get("hospitalId")) || undefined, page: Number(q.get("page")) || undefined, pageSize: Number(q.get("pageSize")) || undefined }));
});
