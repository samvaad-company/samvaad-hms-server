/**
 * The files behind lab and radiology reports: which download links the HMS accepts for a new upload, and reading a stored one.
 */
import { getConfig } from "@/config/env";
import { AppError, BadRequestError, NotFoundError } from "@/lib/errors";
import { ApiResponse } from "@/http/web";
import { type Session } from "@/auth/session";
import { reportFolder, type ReportKind } from "@shared/lib/report-path";

/** Only the hospital's own file storage: the address in a record is never fetched blindly. */
const STORAGE_URL = /^https:\/\/(firebasestorage\.googleapis\.com|storage\.googleapis\.com)\//;
const MAX_BYTES = 25 * 1024 * 1024;

/**
 * A newly uploaded report must be a download link to a file in the uploader's own folder for this very test. Without this, a link to
 * any file at all (another hospital's, or someone's own server) could be attached to a patient's test.
 */
export function assertUploadedReportUrl(fileUrl: string, actor: Session, kind: ReportKind, testId: number): void {
  const m = /^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/([^/]+)\/o\/([^/?#]+)\?/.exec(fileUrl);
  let path = "";
  try { path = m ? decodeURIComponent(m[2]) : ""; } catch { /* not a path we made */ }
  const bucket = getConfig().firebaseStorageBucket;
  const folder = reportFolder(actor.userId, kind, testId);
  const name = path.startsWith(folder) ? path.slice(folder.length) : "";
  if (!m || (bucket && m[1] !== bucket) || !name || name.includes("/") || name === "..") {
    throw new BadRequestError("The file must be the one just uploaded to the hospital's storage for this test. Refresh the page and upload it again.");
  }
}

const MIME_BY_EXT: Record<string, string> = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", heic: "image/heic" };
export const mimeOfName = (name: string): string => MIME_BY_EXT[name.toLowerCase().split(".").pop() ?? ""] ?? "application/octet-stream";

export interface ReportFileBytes { data: Buffer; mimeType: string }

/** The bytes of a stored report, whether it is a data URL (old records) or a link into the hospital's cloud storage. */
export async function readReportBytes(stored: string | null | undefined, fileName: string): Promise<ReportFileBytes> {
  if (!stored) throw new NotFoundError("Report document");
  if (stored.startsWith("data:")) {
    const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(stored);
    if (!m) throw new NotFoundError("Report document");
    return { data: m[2] ? Buffer.from(m[3], "base64") : Buffer.from(decodeURIComponent(m[3])), mimeType: m[1] || mimeOfName(fileName) };
  }
  if (!STORAGE_URL.test(stored)) throw new NotFoundError("Report document");
  const res = await fetch(stored, { redirect: "error", signal: AbortSignal.timeout(20_000) }).catch(() => null);
  if (!res || !res.ok) throw new AppError(502, "INTERNAL", "The report could not be fetched just now. Please try again in a moment.");
  const data = Buffer.from(await res.arrayBuffer());
  if (data.length > MAX_BYTES) throw new AppError(502, "INTERNAL", "This report file is too large.");
  const type = (res.headers.get("content-type") ?? "").split(";")[0].trim();
  return { data, mimeType: type && type !== "application/octet-stream" ? type : mimeOfName(fileName) };
}

/** A report file sent to a signed-in person: shown in place, never cached, never sniffed into something else. */
export function reportFileResponse(file: { data: Buffer; mimeType: string; fileName: string }): ApiResponse {
  const type = Object.values(MIME_BY_EXT).includes(file.mimeType) ? file.mimeType : "application/octet-stream";
  const safe = file.fileName.replace(/[^\w.\- ]+/g, "_");
  return new ApiResponse(new Uint8Array(file.data), { status: 200, headers: {
    "Content-Type": type, "Content-Length": String(file.data.length),
    "Content-Disposition": `inline; filename="${safe}"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
