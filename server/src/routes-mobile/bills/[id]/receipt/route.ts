import { ApiResponse } from "@/http/web";
import { mobile, idOf } from "@/mobile/gateway";
import { receiptPdf } from "@/mobile/documents-pdf";

/** App: the bill's receipt as a PDF (Receipt-<billNumber>.pdf). */
export const GET = mobile(async ({ patient, params }) => {
  const { data, fileName } = await receiptPdf(patient, idOf(params.id));
  return new ApiResponse(new Uint8Array(data), { status: 200, headers: {
    "Content-Type": "application/pdf", "Content-Length": String(data.length), "Content-Disposition": "attachment; filename=\"" + fileName + "\"",
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
});
