/**
 * Patient mobile app: the profile photo. The picture is kept in the file store; the app gets a link that works without a login header
 * (an image view cannot send one). The link carries a signed token naming the patient and the photo's version, so it cannot be guessed and
 * stops working the moment the photo is replaced.
 */
import { getStorage } from "@/storage";
import { AppError, BadRequestError, NotFoundError } from "@/lib/errors";
import { signPayload, verifyPayload } from "@/auth/session";
import { publicOrigin } from "@/http/web";
import { sniffType } from "@/services/portal-records-service";
import { audit } from "@/services/audit";
import { getRec, putRec } from "@/mobile/store";
import { type PatientRow } from "@/db/tables";

const MAX_BYTES = 5 * 1024 * 1024;
const PURPOSE = "mobile-photo";
const TEN_YEARS = 10 * 365 * 24 * 3600;
const IMAGE = new Set(["image/jpeg", "image/png", "image/webp", "image/heic"]);

export async function savePhoto(patient: PatientRow, file: File, req: Request): Promise<string> {
  if (!file.type.startsWith("image/")) throw new BadRequestError("Please upload an image file.");
  if (file.size > MAX_BYTES) throw new AppError(400, "BAD_REQUEST", "Image must be under 5MB.");
  const data = Buffer.from(await file.arrayBuffer());
  const type = sniffType(data);
  if (!type || !IMAGE.has(type)) throw new BadRequestError("Please upload an image file.");
  const stored = await getStorage().put({ data, fileName: `profile-${patient.id}`, mimeType: type });
  const old = await getRec("photo", patient.id, "main");
  if (old?.data.storageKey) await getStorage().remove(String(old.data.storageKey)).catch(() => undefined);
  const version = Number(old?.data.version ?? 0) + 1;
  const { token } = await signPayload(PURPOSE, { pid: patient.id, v: version }, TEN_YEARS);
  const url = `${publicOrigin(req)}/m/api/photos/${token}`;
  await putRec("photo", patient.id, "main", { storageKey: stored.key, mime: type, version, url }, patient.hospital_id);
  await audit(null, "update", "patient_photo", patient.id, { via: "patient-app" });
  return url;
}

/** The picture behind a photo link, or 404. */
export async function readPhoto(token: string): Promise<{ data: Buffer; mime: string }> {
  const p = await verifyPayload<{ pid?: number; v?: number }>(PURPOSE, token);
  if (!p || typeof p.pid !== "number") throw new NotFoundError("Photo");
  const rec = await getRec("photo", p.pid, "main");
  if (!rec || Number(rec.data.version) !== p.v) throw new NotFoundError("Photo");
  const data = await getStorage().get(String(rec.data.storageKey));
  if (!data) throw new NotFoundError("Photo");
  return { data, mime: String(rec.data.mime) };
}
