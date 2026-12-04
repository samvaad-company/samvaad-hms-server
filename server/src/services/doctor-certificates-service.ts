/**
 * A doctor's registration and degree certificates. Kept on the doctor record, not in the general documents, so that only
 * those who manage doctors (and the doctor themself) can open them.
 */
import { doctorsRepo } from "@/repositories";
import { type DoctorRow } from "@/db/tables";
import { BadRequestError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { getStorage } from "@/storage";
import { audit } from "@/services/audit";
import { assertOwnedByHospital } from "@/services/hospital-scope";
import { can } from "@/auth/rbac";
import { type Session } from "@/auth/session";

const KINDS = ["registration", "degree"] as const;
type Kind = (typeof KINDS)[number];
const MAX_BYTES = 5 * 1024 * 1024;

/** What the file really is, from its first bytes (the type the browser claims is not trusted). */
function sniff(b: Buffer): string | null {
  if (b.subarray(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  if (b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

async function doctorFor(id: number, kind: string, actor: Session, change: boolean): Promise<{ row: DoctorRow; kind: Kind }> {
  if (!KINDS.includes(kind as Kind)) throw new NotFoundError("Certificate");
  const row = await doctorsRepo.getRow(id);
  assertOwnedByHospital(row, actor, "Doctor");
  const own = actor.doctorId != null && actor.doctorId === id;
  if (!own && !can(actor.role, "doctors", change ? "edit" : "add", actor.hospitalId)) {
    throw new ForbiddenError("Only those who manage doctors, or the doctor, can use these certificates");
  }
  return { row: row as DoctorRow, kind: kind as Kind };
}

export async function saveCertificate(id: number, kindName: string, file: unknown, actor: Session) {
  const { row, kind } = await doctorFor(id, kindName, actor, true);
  if (!(file instanceof File) || file.size === 0) throw new BadRequestError("Choose a file to upload");
  if (file.size > MAX_BYTES) throw new BadRequestError("The file is too large (5 MB at most)");
  const data = Buffer.from(await file.arrayBuffer());
  const mime = sniff(data);
  if (!mime) throw new BadRequestError("Upload a PDF, PNG, JPEG or WebP file");
  const stored = await getStorage().put({ data, fileName: file.name || `${kind}-certificate`, mimeType: mime });
  const old = row.certificates?.[kind];
  await doctorsRepo.update(id, {
    certificates: { ...row.certificates, [kind]: { key: stored.key, fileName: stored.fileName, mimeType: mime, uploadedBy: actor.name, uploadedAt: new Date().toISOString() } },
  });
  if (old) await getStorage().remove(old.key);
  await audit(actor, "upload", "doctor", id, { certificate: kind, fileName: stored.fileName });
  return { kind, fileName: stored.fileName };
}

export async function readCertificate(id: number, kindName: string, actor: Session) {
  const { row, kind } = await doctorFor(id, kindName, actor, false);
  const saved = row.certificates?.[kind];
  const data = saved ? await getStorage().get(saved.key) : null;
  if (!saved || !data) throw new NotFoundError("Certificate");
  return { data, fileName: saved.fileName, mimeType: saved.mimeType };
}

/** For a doctor who is being deleted. */
export async function removeCertificates(row: DoctorRow) {
  for (const kind of KINDS) {
    const saved = row.certificates?.[kind];
    if (saved) await getStorage().remove(saved.key);
  }
}
