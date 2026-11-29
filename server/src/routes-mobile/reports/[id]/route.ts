import { ApiResponse } from "@/http/web";
import { mobile } from "@/mobile/gateway";
import { portalRecordFile } from "@/services/portal-records-service";

/** App (older screen): the file of one report (id as listed: lab-31, radiology-4, doc-12). ?mode=download to save it instead of opening it. */
export const GET = mobile(async ({ patient, params, url }) => {
  const file = await portalRecordFile(params.id, patient.id);
  const safe = file.fileName.replace(/[^\w.\- ]+/g, "_");
  return new ApiResponse(new Uint8Array(file.data), { status: 200, headers: {
    "Content-Type": file.mimeType, "Content-Length": String(file.data.length),
    "Content-Disposition": (url.searchParams.get("mode") === "download" ? "attachment" : "inline") + "; filename=\"" + safe + "\"",
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
});
