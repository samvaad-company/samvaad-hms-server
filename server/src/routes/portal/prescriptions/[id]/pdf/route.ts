import { ApiResponse, type ApiRequest } from "@/http/web";
import { withRoute } from "@/http/handler";
import { parseId } from "@/http/crud";
import { requirePortalKey, portalPatientId } from "@/auth/portal";
import { handwrittenPdf } from "@/services/handwritten-rx-pdf";

/** Patient portal: a handwritten prescription as a PDF. ?patientId=… 404 when it is not this patient's or was typed. */
export const GET = withRoute(async (req: ApiRequest, ctx: { params: Promise<{ id: string }> }) => {
  requirePortalKey(req);
  const q = new URL(req.url, "http://localhost").searchParams;
  const { data, fileName } = await handwrittenPdf(portalPatientId(q.get("patientId")), parseId((await ctx.params).id));
  return new ApiResponse(new Uint8Array(data), { status: 200, headers: {
    "Content-Type": "application/pdf", "Content-Length": String(data.length), "Content-Disposition": `attachment; filename="${fileName}"`,
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
});
