import { AppError, BadRequestError } from "@/lib/errors";
import { mobile, replyCreated } from "@/mobile/gateway";
import { PORTAL_CATEGORIES, portalUpload, sniffType } from "@/services/portal-records-service";

const TEN_MB = 10 * 1024 * 1024;

/**
 * App: upload papers. multipart/form-data: category, title? (at most 120), and file (repeat the field for up to 10 files).
 * Each file: PDF, JPG, PNG, WEBP or HEIC (judged by its content), at most 10 MB. They wait for the hospital to look at them.
 */
export const POST = mobile(async ({ req, patient }) => {
  const form = await req.formData().catch(() => null);
  if (!form) throw new BadRequestError("Please choose a file to upload.");
  const category = String(form.get("category") ?? "");
  if (!(PORTAL_CATEGORIES as readonly string[]).includes(category)) throw new BadRequestError("Choose what kind of document this is.");
  const files = form.getAll("file").filter((f): f is File => f instanceof File);
  if (files.length === 0) throw new BadRequestError("Please choose a file to upload.");
  if (files.length > 10) throw new BadRequestError("You can upload up to 10 files at a time.");
  for (const f of files) {
    if (f.size > TEN_MB) throw new AppError(413, "BAD_REQUEST", "Each file must be 10 MB or smaller.");
    if (f.size > 0 && !sniffType(Buffer.from(await f.slice(0, 16).arrayBuffer()))) throw new AppError(415, "BAD_REQUEST", "Only PDF, JPG, PNG, WEBP or HEIC files can be uploaded.");
  }
  const items = [];
  for (const f of files) items.push(await portalUpload(patient.id, f, { category, title: form.get("title"), note: form.get("note") }));
  return replyCreated({ items });
});
