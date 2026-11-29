import { AppError, BadRequestError } from "@/lib/errors";
import { mobile, replyCreated } from "@/mobile/gateway";
import { portalUpload, sniffType } from "@/services/portal-records-service";
import { reportOf } from "@/mobile/reports-adapter";

/** App (older screen): upload one file. multipart/form-data: file, title. Up to 10 MB. */
export const POST = mobile(async ({ req, patient }) => {
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw new BadRequestError("Please choose a file to upload.");
  if (file.size > 10 * 1024 * 1024) throw new AppError(413, "BAD_REQUEST", "Each file must be 10 MB or smaller.");
  if (file.size > 0 && !sniffType(Buffer.from(await file.slice(0, 16).arrayBuffer()))) throw new AppError(415, "BAD_REQUEST", "Only PDF, JPG, PNG, WEBP or HEIC files can be uploaded.");
  return replyCreated({ report: reportOf(await portalUpload(patient.id, file, { category: "Other", title: form?.get("title") })) });
});
