/**
 * Signatures and stamps placed by hand on a patient's insurance form (claim or pre-auth). A position is kept as fractions of the page as
 * it is seen (0 to 1 from the top-left), so what is dropped on screen is printed in the same place whatever the page size.
 */
export type SigningFormType = "claim" | "preauth";

export type MarkKind = "doctor_signature" | "doctor_stamp" | "hospital_stamp" | "patient" | "extra";

/** The pictures a pre-auth form prints by itself at the insurer's fixed places. One that is "taken over" is placed by hand instead. */
export type AutoKind = "doctorSignature" | "doctorStamp" | "hospitalStamp" | "patientSignature";
export const AUTO_KINDS: AutoKind[] = ["doctorSignature", "doctorStamp", "hospitalStamp", "patientSignature"];

export const MARK_LABELS: Record<MarkKind, string> = {
  doctor_signature: "Doctor's signature", doctor_stamp: "Doctor's stamp", hospital_stamp: "Hospital stamp", patient: "Patient's signature", extra: "Extra signature",
};

export const MAX_MARKS = 80;

export interface MarkPlace {
  /** Page number from 0. */
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A picture used on this form: copied onto it when first placed, so a later change to the saved one does not alter this form. */
export interface SigningImage {
  id: string;
  kind: MarkKind;
  /** Whose it is, as shown to people: "Dr. Sophia Adams", "Hospital stamp", "Relative of patient". */
  name: string;
  image: string;
  /** Set on a doctor's signature or stamp, so that doctor can be told when it is put on a form. */
  doctorId?: number | null;
}

export interface SigningMarkInput extends MarkPlace {
  id: string;
  /** Null for an empty extra box, to be signed by hand on the printout. */
  imageId: string | null;
  kind: MarkKind;
  /** Printed under an extra signature: the signer's name or role. */
  label: string;
}

export interface SigningMark extends SigningMarkInput {
  placedBy: string;
  placedAt: string;
  movedBy?: string;
  movedAt?: string;
}

export type SavedAssetKind = "doctor_signature" | "doctor_stamp" | "hospital_stamp";

/** A saved signature or stamp that can be put on forms. */
export interface LibraryItem {
  assetId: number;
  kind: SavedAssetKind;
  /** Null for the hospital's stamp. */
  doctorId: number | null;
  name: string;
  image: string;
  /** Saved by the doctor themself (only they can change it). */
  own: boolean;
}

export interface FormSigningDTO {
  formType: SigningFormType;
  formRef: number;
  formKey: string;
  /** This person may place, move and remove signatures. */
  canSign: boolean;
  version: number;
  images: SigningImage[];
  marks: SigningMark[];
  takenOver: AutoKind[];
  /** Saved signatures and stamps: only sent to someone who may sign. */
  library: LibraryItem[];
  doctors: { id: number; name: string }[];
  /** The treating doctor on this form, offered first. */
  doctorId: number | null;
}

/** A saved signature or stamp (assetId), a picture already on the pre-auth form (auto), or a new patient or extra signature. */
export type NewImageInput = { id: string; assetId: number } | { id: string; auto: AutoKind } | { id: string; kind: "patient" | "extra"; name: string; image: string };

export interface SaveSigningInput {
  version: number;
  marks: SigningMarkInput[];
  newImages: NewImageInput[];
  takenOver: AutoKind[];
}
