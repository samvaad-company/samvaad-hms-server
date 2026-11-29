import { ApiResponse } from "@/http/web";
import { mobile, idOf } from "@/mobile/gateway";
import { prescriptionPdf } from "@/mobile/documents-pdf";

/** App: the half prescription as a PDF. The page uses the built-in fonts, so the directions are in English. */
export const GET = mobile(async ({ patient, params }) => {
  const { data, fileName } = await prescriptionPdf(patient, idOf(params.id));
  return new ApiResponse(new Uint8Array(data), { status: 200, headers: {
    "Content-Type": "application/pdf", "Content-Length": String(data.length), "Content-Disposition": "attachment; filename=\"" + fileName + "\"",
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
});
