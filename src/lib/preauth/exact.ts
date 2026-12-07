/** Builds the insurer's own PDF form with a pre-auth form's details printed in its boxes (browser side). */
import type { PreauthDTO, PreauthValues } from "../../types/preauth";
import { EXACT_FORMS } from "./forms";
import { fillPreauthPdf, type PdfTemplate } from "./pdf-fill";
import { PDFDocument } from "pdf-lib";
import { applyMarks, spotToPlace } from "../signing/apply";
import { AUTO_KINDS, type AutoKind, type FormSigningDTO, type MarkPlace } from "../../types/signing";

const cache = new Map<string, Promise<unknown>>();
const once = <T>(key: string, load: () => Promise<T>) => { if (!cache.has(key)) cache.set(key, load().catch((e) => { cache.delete(key); throw e; })); return cache.get(key) as Promise<T>; };

export const hasExactForm = (formKey: string | undefined): boolean => !!formKey && formKey in EXACT_FORMS;

export async function buildExactPdf(form: Pick<PreauthDTO, "formKey" | "formName" | "patientName" | "doctorSignatureImg" | "doctorStampImg" | "hospitalStampImg" | "doctorSignedAt"> & { patientSignatureImg?: string | null }, values: PreauthValues, signing?: Pick<FormSigningDTO, "marks" | "images" | "takenOver"> | null): Promise<Blob> {
  const [pdf, tpl] = await loadExact(form.formKey);
  // A picture that has been moved by hand is no longer printed at the insurer's fixed place.
  const auto = (kind: AutoKind, img: string | null | undefined) => (signing?.takenOver.includes(kind) ? null : img);
  const bytes = await fillPreauthPdf(pdf, tpl, values, {
    doctorSignatureImg: auto("doctorSignature", form.doctorSignatureImg), doctorStampImg: auto("doctorStamp", form.doctorStampImg), hospitalStampImg: auto("hospitalStamp", form.hospitalStampImg), patientSignatureImg: auto("patientSignature", form.patientSignatureImg),
    defaultDate: form.doctorSignedAt?.slice(0, 10) ?? null, patientName: form.patientName, formName: form.formName,
  });
  const signed = signing ? await applyMarks(bytes, signing.marks, signing.images) : bytes;
  return new Blob([signed as BlobPart], { type: "application/pdf" });
}

function loadExact(formKey: string): Promise<[Uint8Array, PdfTemplate]> {
  const ex = EXACT_FORMS[formKey];
  if (!ex) throw new Error("This insurer's form isn't available as a PDF yet.");
  return Promise.all([
    // "no-cache" makes the browser check for a newer copy each time the page opens, so a corrected form layout is used straight away.
    once(ex.pdf, async () => new Uint8Array(await (await fetch(ex.pdf, { cache: "no-cache" })).arrayBuffer())),
    once(ex.template, async () => (await (await fetch(ex.template, { cache: "no-cache" })).json()) as PdfTemplate),
  ]);
}

/** Where the insurer's form prints each picture by itself, as placements that can then be moved. */
export async function fixedPlaces(formKey: string): Promise<Partial<Record<AutoKind, MarkPlace[]>>> {
  const [pdf, tpl] = await loadExact(formKey);
  const pages = (await PDFDocument.load(pdf)).getPages().map((p) => p.getSize());
  const out: Partial<Record<AutoKind, MarkPlace[]>> = {};
  for (const kind of AUTO_KINDS) {
    const spots = tpl.images[kind];
    if (spots) out[kind] = (Array.isArray(spots) ? spots : [spots]).filter((s) => pages[s.p]).map((s) => spotToPlace(pages[s.p], s));
  }
  return out;
}

export function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name.replace(/[^\w.\- ]+/g, "_");
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Opens the PDF in a hidden frame and prints it. If the browser won't print from a frame, opens it in a new tab instead. */
export function printBlob(blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  frame.src = url;
  frame.onload = () => {
    try { frame.contentWindow?.focus(); frame.contentWindow?.print(); }
    catch { window.open(url, "_blank"); }
    setTimeout(() => { frame.remove(); URL.revokeObjectURL(url); }, 60_000);
  };
  document.body.appendChild(frame);
}
