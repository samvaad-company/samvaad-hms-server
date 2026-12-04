/** One of a doctor's certificates: open it (GET) or upload it (POST, multipart field "file"). */
import { ApiResponse, type ApiRequest } from "@/http/web";
import { withRoute } from "@/http/handler";
import { created } from "@/http/response";
import { requireSession } from "@/auth/server";
import { parseId } from "@/http/crud";
import { readCertificate, saveCertificate } from "@/services/doctor-certificates-service";

type Ctx = { params: Promise<{ id: string; kind: string }> };

export const GET = withRoute(async (_req: ApiRequest, ctx: Ctx) => {
  const session = await requireSession();
  const { id, kind } = await ctx.params;
  const file = await readCertificate(parseId(id), kind, session);
  return new ApiResponse(new Uint8Array(file.data), {
    status: 200,
    headers: {
      "Content-Type": file.mimeType,
      "Content-Disposition": `inline; filename="${encodeURIComponent(file.fileName)}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
});

export const POST = withRoute(async (req: ApiRequest, ctx: Ctx) => {
  const session = await requireSession();
  const { id, kind } = await ctx.params;
  const form = await req.formData();
  return created(await saveCertificate(parseId(id), kind, form.get("file"), session));
});
