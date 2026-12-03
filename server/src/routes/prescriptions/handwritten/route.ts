import { type ApiRequest } from "@/http/web";
import { withRoute } from "@/http/handler";
import { created } from "@/http/response";
import { requirePermission } from "@/auth/server";
import { BadRequestError } from "@/lib/errors";
import { createHandwrittenPrescription, MAX_INK_BODY } from "@/services/handwritten-rx-service";

export const POST = withRoute(async (req: ApiRequest) => {
  const session = await requirePermission("prescriptions", "write");
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) throw new BadRequestError("Send JSON");
  if (Number(req.headers.get("content-length") ?? 0) > MAX_INK_BODY) throw new BadRequestError("The pages are too large to save");
  const text = await req.text();
  if (text.length > MAX_INK_BODY) throw new BadRequestError("The pages are too large to save");
  let body: unknown;
  try { body = JSON.parse(text); } catch { throw new BadRequestError("Send JSON"); }
  return created(await createHandwrittenPrescription(body, session));
});
