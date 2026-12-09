import { type ApiRequest } from "@/http/web";
import { withRoute } from "@/http/handler";
import { readJson } from "@/http/query";
import { ok, created } from "@/http/response";
import { requireOtSheets } from "@/auth/ot-sheets-access";
import { createOtFile, listOtFiles } from "@/services/ot-files-service";

/** ?admissionId= &q= — OT sheets, newest surgery first. */
export const GET = withRoute(async (req: ApiRequest) => {
  const session = await requireOtSheets("read");
  const url = new URL(req.url);
  return ok(await listOtFiles(session, { admissionId: Number(url.searchParams.get("admissionId")) || undefined, q: url.searchParams.get("q") ?? "" }));
});

/** { admissionId, bookingId?, procedure, … } — open the sheets for an inpatient's surgery. */
export const POST = withRoute(async (req: ApiRequest) => {
  const session = await requireOtSheets("add");
  return created(await createOtFile(await readJson(req), session));
});
