/**
 * Signatures and stamps placed by hand on a patient's insurance forms.
 *
 * Who: only a role with the "signing" permission (by default the hospital's admin and the insurance desk; the admin can change this under
 * Roles) may see the saved signatures, save new ones, or place, move and remove them. Anyone who can open a form sees and prints it as
 * signed. Every placement keeps who made it and when, each change is written to the audit log, and a doctor is
 * notified when someone else puts their signature or stamp on a form. Positions are saved per patient form;
 * each picture is copied onto the form when first used. A patient's signature stays with the form until it is deleted from it.
 */
import { createHash } from "node:crypto";
import { doctorsRepo, formSigningsRepo, ipdRepo, signatureAssetsRepo, usersRepo } from "@/repositories";
import type { DoctorRow, FormSigningRow, IpdAdmissionRow, SignatureAssetRow, UserRow } from "@/db/tables";
import { type Session } from "@/auth/session";
import { can } from "@/auth/rbac";
import { ConflictError, ForbiddenError, ValidationError } from "@/lib/errors";
import { withKeyLocks } from "@/lib/key-lock";
import { assertOwnedByHospital, requireHospitalId, scopeToHospital } from "@/services/hospital-scope";
import { audit } from "@/services/audit";
import { getForm } from "@/services/preauth-service";
import { findAsset } from "@/services/signature-assets-service";
import { doctorUserIds, notifyUsers } from "@/services/notifications-service";
import { ALL_CLAIM_FORMS } from "@shared/lib/claims/forms";
import { AUTO_KINDS, MARK_LABELS, MAX_MARKS, type AutoKind, type FormSigningDTO, type LibraryItem, type MarkKind, type SavedAssetKind, type SigningFormType, type SigningImage, type SigningMark, type SigningMarkInput } from "@shared/types/signing";

const IMAGE = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/;
const MAX_CHARS = 450_000;
const MAX_IMAGES = 20;
const ID = /^[A-Za-z0-9_-]{1,40}$/;

/** Doctor pictures saved by the desk are kept apart from the ones a doctor saves, which only that doctor can change. owner_id = doctor's id. */
const DESK: Record<"doctor_signature" | "doctor_stamp", string> = { doctor_signature: "desk_doctor_signature", doctor_stamp: "desk_doctor_stamp" };

const bad = (field: string, message: string) => new ValidationError([{ field, message }]);
const obj = (v: unknown) => (typeof v === "object" && v !== null && !Array.isArray(v) ? v : {}) as Record<string, unknown>;

const maySign = (actor: Session) => can(actor.role, "signing", "write", actor.hospitalId);
function requireSigner(actor: Session): number {
  const hid = requireHospitalId(actor);
  if (!maySign(actor)) throw new ForbiddenError(`Your role (${actor.role}) cannot use signatures or stamps.`);
  return hid;
}

/** A picture the pre-auth form already carries (signed, stamped or taken from the patient), which can be placed by hand. */
type OnForm = Partial<Record<AutoKind, Omit<SigningImage, "id">>>;
interface Target { type: SigningFormType; ref: number; key: string; patientId: number | null; doctorId: number | null; onForm: OnForm; patientName: string; formName: string }

/** The form being signed, if this person may open it. */
async function target(typeRaw: string, ref: number, keyRaw: string | null, actor: Session): Promise<Target> {
  requireHospitalId(actor);
  if (typeRaw === "preauth") {
    const form = await getForm(ref, actor);
    const onForm: OnForm = {};
    if (form.doctorSignatureImg) onForm.doctorSignature = { kind: "doctor_signature", name: form.doctorSignedBy ?? form.doctorName, image: form.doctorSignatureImg, doctorId: form.doctorId };
    if (form.doctorStampImg) onForm.doctorStamp = { kind: "doctor_stamp", name: form.doctorSignedBy ?? form.doctorName, image: form.doctorStampImg, doctorId: form.doctorId };
    if (form.hospitalStampImg) onForm.hospitalStamp = { kind: "hospital_stamp", name: "Hospital stamp", image: form.hospitalStampImg };
    if (form.patientSignatureImg) onForm.patientSignature = { kind: "patient", name: form.patientName, image: form.patientSignatureImg };
    return { type: "preauth", ref, key: form.formKey, patientId: form.patientId, doctorId: form.doctorId, onForm, patientName: form.patientName, formName: form.formName };
  }
  if (typeRaw !== "claim") throw bad("type", "that isn't a form that can be signed");
  if (!can(actor.role, "tpa", "read", actor.hospitalId)) throw new ForbiddenError(`Your role (${actor.role}) cannot open claim forms.`);
  const adm = (await ipdRepo.getRow(ref)) as IpdAdmissionRow | null;
  assertOwnedByHospital(adm, actor, "Admission");
  const claimForm = ALL_CLAIM_FORMS.find((f) => f.key === keyRaw);
  if (!claimForm) throw bad("formKey", "choose the insurer's claim form");
  return { type: "claim", ref, key: keyRaw as string, patientId: adm!.patient_id ?? null, doctorId: adm!.doctor_id ?? null, onForm: {}, patientName: adm!.patient_name, formName: `${claimForm.name} claim form` };
}

async function findRow(hid: number, t: Target): Promise<FormSigningRow | null> {
  const { rows } = await formSigningsRepo.listRows({ unpaged: true, filters: [{ column: "hospital_id", op: "eq", value: hid }, { column: "form_type", op: "eq", value: t.type }, { column: "form_ref", op: "eq", value: t.ref }, { column: "form_key", op: "eq", value: t.key }] } as never);
  return (rows as FormSigningRow[])[0] ?? null;
}

async function doctorsOf(actor: Session): Promise<DoctorRow[]> {
  const { rows } = await doctorsRepo.listRows(scopeToHospital({ unpaged: true }, actor));
  return (rows as DoctorRow[]).sort((a, b) => a.name.localeCompare(b.name));
}

/** The saved signatures and stamps. A doctor's own comes before one the desk saved for them. */
async function library(actor: Session, doctors: DoctorRow[]): Promise<LibraryItem[]> {
  const hid = requireSigner(actor);
  const [{ rows: assets }, { rows: users }] = await Promise.all([
    signatureAssetsRepo.listRows({ unpaged: true, filters: [{ column: "hospital_id", op: "eq", value: hid }] } as never),
    usersRepo.listRows({ unpaged: true, filters: [{ column: "hospital_id", op: "eq", value: hid }] } as never),
  ]);
  const doctorName = new Map(doctors.map((d) => [d.id, d.name]));
  const doctorOfUser = new Map((users as UserRow[]).filter((u) => u.role === "Doctor" && u.doctor_id).map((u) => [u.id, u.doctor_id as number]));
  const out: LibraryItem[] = [];
  for (const a of assets as SignatureAssetRow[]) {
    if (a.kind === "hospital_stamp") { out.push({ assetId: a.id, kind: "hospital_stamp", doctorId: null, name: "Hospital stamp", image: a.image, own: false }); continue; }
    const desk = a.kind === DESK.doctor_signature ? "doctor_signature" : a.kind === DESK.doctor_stamp ? "doctor_stamp" : null;
    const kind = desk ?? (a.kind === "doctor_signature" || a.kind === "doctor_stamp" ? a.kind : null);
    if (!kind) continue;
    const doctorId = desk ? a.owner_id : doctorOfUser.get(a.owner_id);
    const name = doctorId ? doctorName.get(doctorId) : undefined;
    if (!doctorId || !name) continue;
    out.push({ assetId: a.id, kind, doctorId, name, image: a.image, own: !desk });
  }
  return out.sort((a, b) => Number(b.own) - Number(a.own) || a.name.localeCompare(b.name));
}

async function dto(t: Target, row: FormSigningRow | null, actor: Session): Promise<FormSigningDTO> {
  const canSign = maySign(actor);
  const doctors = canSign ? await doctorsOf(actor) : [];
  return {
    formType: t.type, formRef: t.ref, formKey: t.key, canSign, version: row?.version ?? 0,
    images: row?.images ?? [], marks: row?.marks ?? [], takenOver: row?.taken_over ?? [],
    library: canSign ? await library(actor, doctors) : [], doctors: doctors.map((d) => ({ id: d.id, name: d.name })), doctorId: t.doctorId,
  };
}

export async function getSigning(type: string, ref: number, formKey: string | null, actor: Session): Promise<FormSigningDTO> {
  const t = await target(type, ref, formKey, actor);
  return dto(t, await findRow(requireHospitalId(actor), t), actor);
}

/** `{ kind, doctorId?, image }`: saves a doctor's signature or stamp, or the hospital's stamp, for use on any form. */
export async function saveToLibrary(input: unknown, actor: Session): Promise<LibraryItem[]> {
  const hid = requireSigner(actor);
  const b = obj(input);
  const kind = b.kind as SavedAssetKind;
  if (!["doctor_signature", "doctor_stamp", "hospital_stamp"].includes(kind)) throw bad("kind", "that isn't something that can be saved");
  if (typeof b.image !== "string" || !IMAGE.test(b.image)) throw bad("image", "use a PNG or JPEG picture");
  if (b.image.length > MAX_CHARS) throw bad("image", "that picture is too large: keep it under about 300 KB");
  let owner = 0;
  if (kind !== "hospital_stamp") {
    const doctor = (await doctorsRepo.getRow(Number(b.doctorId))) as DoctorRow | null;
    assertOwnedByHospital(doctor, actor, "Doctor");
    owner = doctor!.id;
  }
  const stored = kind === "hospital_stamp" ? kind : DESK[kind];
  await withKeyLocks([`signature-asset:${hid}:${stored}:${owner}`], async () => {
    const existing = await findAsset(hid, stored as never, owner);
    if (existing) await signatureAssetsRepo.update(existing.id, { image: b.image as string, updated_by: actor.name });
    else await signatureAssetsRepo.create({ hospital_id: hid, kind: stored, owner_id: owner, image: b.image as string, updated_by: actor.name });
  });
  await audit(actor, "signature_asset.set", "signature_asset", stored, { owner });
  return library(actor, await doctorsOf(actor));
}

/** Removes a saved picture (never one a doctor saved themself). Forms it is already on keep their copy. */
export async function removeFromLibrary(assetId: number, actor: Session): Promise<LibraryItem[]> {
  requireSigner(actor);
  const row = (await signatureAssetsRepo.getRow(assetId)) as SignatureAssetRow | null;
  assertOwnedByHospital(row, actor, "Saved signature");
  if (row!.kind !== "hospital_stamp" && row!.kind !== DESK.doctor_signature && row!.kind !== DESK.doctor_stamp) throw new ForbiddenError("A signature a doctor saved can only be removed by that doctor.");
  await signatureAssetsRepo.remove(assetId);
  await audit(actor, "signature_asset.remove", "signature_asset", row!.kind, { owner: row!.owner_id });
  return library(actor, await doctorsOf(actor));
}

/** The pictures this save brings onto the form. A saved signature or stamp is copied from the library here, never taken from the browser. */
async function incoming(list: unknown, saved: LibraryItem[], onForm: OnForm): Promise<Map<string, SigningImage>> {
  const out = new Map<string, SigningImage>();
  if (!Array.isArray(list)) return out;
  if (list.length > MAX_IMAGES) throw bad("newImages", "that is too many pictures at once");
  for (const raw of list) {
    const x = obj(raw);
    if (typeof x.id !== "string" || !ID.test(x.id)) throw bad("newImages", "a picture has no usable id");
    if (x.assetId !== undefined) {
      const item = saved.find((i) => i.assetId === Number(x.assetId));
      if (!item) throw bad("newImages", "that saved signature or stamp is no longer there");
      if (!IMAGE.test(item.image)) throw bad("newImages", `the saved picture of ${item.name} can't be printed. Save it again as a PNG or JPEG`);
      out.set(x.id, { id: x.id, kind: item.kind, name: item.name, image: item.image, doctorId: item.doctorId });
    } else if (x.auto !== undefined) {
      const own = onForm[x.auto as AutoKind];
      if (!own || !IMAGE.test(own.image)) throw bad("newImages", "that picture is no longer on the form");
      out.set(x.id, { id: x.id, ...own });
    } else {
      if (x.kind !== "patient" && x.kind !== "extra") throw bad("newImages", "only a patient's or an extra signature can be added this way");
      if (typeof x.image !== "string" || !IMAGE.test(x.image)) throw bad("newImages", "use a PNG or JPEG picture");
      if (x.image.length > MAX_CHARS) throw bad("newImages", "that picture is too large: keep it under about 300 KB");
      out.set(x.id, { id: x.id, kind: x.kind, name: String(x.name ?? "").trim().slice(0, 80) || MARK_LABELS[x.kind], image: x.image });
    }
  }
  return out;
}

const round = (n: number) => Math.round(n * 100000) / 100000;

function cleanMark(raw: unknown, images: Map<string, SigningImage>): SigningMarkInput {
  const x = obj(raw);
  if (typeof x.id !== "string" || !ID.test(x.id)) throw bad("marks", "a placement has no usable id");
  const num = (k: "x" | "y" | "w" | "h") => {
    const n = Number(x[k]);
    if (!Number.isFinite(n) || n < 0 || n > 1) throw bad("marks", "a placement is off the page");
    return round(n);
  };
  const page = Number(x.page);
  if (!Number.isInteger(page) || page < 0 || page > 99) throw bad("marks", "a placement is on a page that doesn't exist");
  const place = { page, x: num("x"), y: num("y"), w: num("w"), h: num("h") };
  if (place.w < 0.01 || place.h < 0.005 || place.x + place.w > 1.0005 || place.y + place.h > 1.0005) throw bad("marks", "a placement is off the page");
  const label = String(x.label ?? "").trim().slice(0, 80);
  if (x.imageId === null || x.imageId === undefined) {
    if (x.kind !== "extra" || !label) throw bad("marks", "an empty box needs the signer's name or role");
    return { id: x.id, imageId: null, kind: "extra", label, ...place };
  }
  const image = images.get(String(x.imageId));
  if (!image) throw bad("marks", "a placement uses a picture that isn't on this form");
  if (image.kind === "extra" && !label) throw bad("marks", "an extra signature needs the signer's name or role");
  return { id: x.id, imageId: image.id, kind: image.kind, label: image.kind === "extra" ? label : "", ...place };
}

const changed = (a: SigningMarkInput, b: SigningMarkInput) => a.page !== b.page || a.x !== b.x || a.y !== b.y || a.w !== b.w || a.h !== b.h || a.label !== b.label || a.imageId !== b.imageId;

/** `{ version, marks, newImages, takenOver, dropImages? }`: the form's placements as they should now be, and any patient signature to delete from it. Refused if someone else saved in between. */
export async function saveSigning(type: string, ref: number, formKey: string | null, input: unknown, actor: Session): Promise<FormSigningDTO> {
  const hid = requireSigner(actor);
  const t = await target(type, ref, formKey, actor);
  const b = obj(input);
  if (!Array.isArray(b.marks)) throw bad("marks", "send the form's placements");
  if (b.marks.length > MAX_MARKS) throw bad("marks", `a form can hold ${MAX_MARKS} signatures and stamps`);
  const saved = await library(actor, await doctorsOf(actor));
  const added = await incoming(b.newImages, saved, t.onForm);
  const takenOver = t.type === "preauth" && Array.isArray(b.takenOver) ? AUTO_KINDS.filter((k) => (b.takenOver as unknown[]).includes(k)) : [];

  return withKeyLocks([`form-signing:${hid}:${t.type}:${t.ref}:${t.key}`], async () => {
    const row = await findRow(hid, t);
    if (Number(b.version) !== (row?.version ?? 0)) throw new ConflictError("Someone else changed the signatures on this form. Close and open it again, then redo your change.");
    const images = new Map<string, SigningImage>(added);
    // A picture already on the form cannot be replaced under the same id.
    for (const i of row?.images ?? []) images.set(i.id, i);
    // A patient's signature is otherwise kept for placing again, so a wrong one is deleted by name here.
    const drop = new Set(Array.isArray(b.dropImages) ? b.dropImages : []);
    const deleted = new Map((row?.images ?? []).filter((i) => i.kind === "patient" && drop.has(i.id)).map((i) => [i.id, i]));
    for (const id of deleted.keys()) images.delete(id);

    const before = new Map((row?.marks ?? []).map((m) => [m.id, m]));
    const now = new Date().toISOString();
    const seen = new Set<string>();
    const placed: SigningMark[] = [], moved: SigningMark[] = [];
    const marks = (b.marks as unknown[]).map((raw): SigningMark => {
      const m = cleanMark(raw, images);
      if (seen.has(m.id)) throw bad("marks", "two placements have the same id");
      seen.add(m.id);
      const old = before.get(m.id);
      if (!old) { const made = { ...m, placedBy: actor.name, placedAt: now }; placed.push(made); return made; }
      if (!changed(old, m)) return old;
      const next = { ...old, ...m, movedBy: actor.name, movedAt: now };
      moved.push(next);
      return next;
    });
    const removed = [...before.values()].filter((m) => !seen.has(m.id));
    const used = new Set(marks.map((m) => m.imageId));
    // The patient's signature stays with the form so it can be placed again; other unused pictures are dropped.
    const kept = [...images.values()].filter((i) => used.has(i.id) || i.kind === "patient").slice(-MAX_IMAGES);
    const takenBefore: AutoKind[] = row?.taken_over ?? [];

    const patch = { images: kept, marks, taken_over: takenOver, version: (row?.version ?? 0) + 1, updated_by: actor.name };
    const next = (row
      ? await formSigningsRepo.update(row.id, patch)
      : await formSigningsRepo.create({ hospital_id: hid, form_type: t.type, form_ref: t.ref, form_key: t.key, patient_id: t.patientId, ...patch })) as FormSigningRow;

    const note = async (action: string, m: SigningMark) => audit(actor, action, "form_signing", next.id, {
      form: t.type, ref: t.ref, formKey: t.key, patientId: t.patientId, mark: m.id, kind: m.kind as MarkKind, whose: (images.get(m.imageId ?? "") ?? deleted.get(m.imageId ?? ""))?.name ?? m.label, page: m.page + 1,
    });
    for (const m of placed) await note("form_signing.place", m);
    for (const m of moved) await note("form_signing.move", m);
    for (const m of removed) await note("form_signing.remove", m);
    for (const i of deleted.values()) await audit(actor, "form_signing.delete_signature", "form_signing", next.id, { form: t.type, ref: t.ref, formKey: t.key, patientId: t.patientId, whose: i.name });
    if (takenOver.join() !== takenBefore.join()) await audit(actor, "form_signing.automatic_places", "form_signing", next.id, { form: t.type, ref: t.ref, byHand: takenOver });
    await tellDoctors(hid, t, placed, images, actor);
    return dto(t, next, actor);
  });
}

/** Tells a doctor when someone else puts their signature or stamp on a form: one notification per save, however many places. */
async function tellDoctors(hid: number, t: Target, placed: SigningMark[], images: Map<string, SigningImage>, actor: Session): Promise<void> {
  const byDoctor = new Map<number, SigningMark[]>();
  for (const m of placed) {
    const doctorId = images.get(m.imageId ?? "")?.doctorId;
    if (doctorId) byDoctor.set(doctorId, [...(byDoctor.get(doctorId) ?? []), m]);
  }
  for (const [doctorId, marks] of byDoctor) {
    const what = [marks.some((m) => m.kind === "doctor_signature") ? "signature" : "", marks.some((m) => m.kind === "doctor_stamp") ? "stamp" : ""].filter(Boolean).join(" and ");
    const users = (await doctorUserIds(hid, doctorId)).filter((id) => id !== actor.userId);
    await notifyUsers(hid, users, {
      kind: "form_signature_used",
      title: `Your ${what} was put on a form`,
      body: `${actor.name} put it in ${marks.length === 1 ? "1 place" : `${marks.length} places`}: ${t.patientName} · ${t.formName}`,
      link: t.type === "claim" ? `/claim-forms/${t.ref}` : `/preauth/${t.ref}`,
    });
  }
}
