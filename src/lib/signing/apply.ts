/**
 * Prints the signatures and stamps placed on a form onto its PDF. Positions are fractions of the page as a viewer shows it (its crop box,
 * turned by the page's rotation), which is exactly what the placing screen draws, so each mark lands where it was dropped.
 * Works in the browser and in Node (pdf-lib).
 */
import { PDFDocument, StandardFonts, degrees, rgb, type PDFPage } from "pdf-lib";
import type { MarkPlace, SigningImage, SigningMarkInput } from "../../types/signing";

const INK = rgb(0.05, 0.1, 0.45);
const latin = (s: string) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/[^\x20-\x7e\xa0-\xff]/g, "?");

/** A page as it is seen: its size, and where a point measured from the seen top-left falls in the PDF's own coordinates. */
export function seenPage(page: PDFPage): { width: number; height: number; turn: number; toPdf: (u: number, v: number) => { x: number; y: number } } {
  const box = page.getCropBox();
  const turn = ((page.getRotation().angle % 360) + 360) % 360;
  const sideways = turn === 90 || turn === 270;
  const toPdf = (u: number, v: number) =>
    turn === 90 ? { x: box.x + v, y: box.y + u }
      : turn === 180 ? { x: box.x + box.width - u, y: box.y + v }
        : turn === 270 ? { x: box.x + box.width - v, y: box.y + box.height - u }
          : { x: box.x + u, y: box.y + box.height - v };
  return { width: sideways ? box.height : box.width, height: sideways ? box.width : box.height, turn, toPdf };
}

/** The room under an extra signature for the signer's name or role, in points. */
export const LABEL_SIZE = 7.5;
export const LABEL_ROOM = 11;

function dataUrlBytes(url: string): { bytes: Uint8Array; type: "png" | "jpg" } | null {
  const m = /^data:image\/(png|jpeg);base64,(.+)$/.exec(url);
  if (!m) return null;
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { bytes, type: m[1] === "png" ? "png" : "jpg" };
}

export async function applyMarks(pdfBytes: Uint8Array, marks: SigningMarkInput[], images: SigningImage[]): Promise<Uint8Array> {
  if (marks.length === 0) return pdfBytes;
  const doc = await PDFDocument.load(pdfBytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  // Each picture goes into the file once, however many places use it.
  const embedded = new Map<string, Awaited<ReturnType<PDFDocument["embedPng"]>>>();
  for (const img of images) {
    if (!marks.some((m) => m.imageId === img.id)) continue;
    const data = dataUrlBytes(img.image);
    if (!data) throw new Error(`The picture of "${img.name}" can't be printed. Add it again as a PNG or JPEG.`);
    embedded.set(img.id, data.type === "png" ? await doc.embedPng(data.bytes) : await doc.embedJpg(data.bytes));
  }

  for (const m of marks) {
    const page = pages[m.page];
    if (!page) continue; // a page this form no longer has (the placing screen says so)
    const seen = seenPage(page);
    const box = { u: m.x * seen.width, v: m.y * seen.height, w: m.w * seen.width, h: m.h * seen.height };
    const label = m.kind === "extra" ? latin(m.label.trim()) : "";
    const room = label ? Math.min(LABEL_ROOM, box.h / 2) : 0;
    const area = box.h - room;
    const e = m.imageId ? embedded.get(m.imageId) : undefined;
    if (e) {
      const scale = Math.min(box.w / e.width, area / e.height);
      const w = e.width * scale, h = e.height * scale;
      const at = seen.toPdf(box.u + (box.w - w) / 2, box.v + (area - h) / 2 + h);
      page.drawImage(e, { x: at.x, y: at.y, width: w, height: h, rotate: degrees(seen.turn) });
    } else {
      // An empty box: a line to sign on.
      page.drawLine({ start: seen.toPdf(box.u, box.v + area - 1), end: seen.toPdf(box.u + box.w, box.v + area - 1), thickness: 0.8, color: INK });
    }
    if (label) {
      let text = label, size = Math.min(LABEL_SIZE, room * 0.75);
      while (size > 5 && font.widthOfTextAtSize(text, size) > box.w) size -= 0.5;
      while (text.length > 1 && font.widthOfTextAtSize(text, size) > box.w) text = text.slice(0, -1);
      const at = seen.toPdf(box.u + (box.w - font.widthOfTextAtSize(text, size)) / 2, box.v + box.h - 2);
      page.drawText(text, { x: at.x, y: at.y, size, font, color: INK, rotate: degrees(seen.turn) });
    }
  }
  return doc.save();
}

/** A fixed place from a pre-auth template (points from the top-left of an unturned page) as a placement. */
export function spotToPlace(page: { width: number; height: number }, spot: { p: number; x: number; y: number; w: number; h: number }): MarkPlace {
  return { page: spot.p, x: spot.x / page.width, y: spot.y / page.height, w: spot.w / page.width, h: spot.h / page.height };
}
