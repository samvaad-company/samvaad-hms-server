import { ApiResponse } from "@/http/web";
import { mobile } from "@/mobile/gateway";
import { portalRecordFile } from "@/services/portal-records-service";

/** App: the file of one record (lab-31, radiology-4, doc-12). ?inline=1 to open it instead of downloading. 404 for anything that is not this patient's. */
export const GET = mobile(async ({ patient, params, url }) => {
  const file = await portalRecordFile(params.id, patient.id);
  const safe = file.fileName.replace(/[^\w.\- ]+/g, "_");
  return new ApiResponse(new Uint8Array(file.data), { status: 200, headers: {
    "Content-Type": file.mimeType, "Content-Length": String(file.data.length),
    "Content-Disposition": (url.searchParams.get("inline") === "1" ? "inline" : "attachment") + "; filename=\"" + safe + "\"",
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
});
