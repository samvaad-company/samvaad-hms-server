/**
 * The PDF a patient gets of a handwritten prescription: for each page a typed header (hospital, patient, doctor) and, over it, the
 * doctor's pen writing exactly where it was written on the pad. The header lines sit where the pad's sheet shows them, so writing and
 * header do not collide. Built here from the stored ink; the letterhead photo is never included.
 */
import { deflateSync, inflateSync } from "node:zlib";

const PAGE_W = 595, PAGE_H = 842;

export interface InkText { text: string; x: number; /** Distance from the top of the page, in points. */ top: number; size?: number; bold?: boolean; }
export interface InkPage { ink: string; texts: InkText[]; /** Rules across the page, as distances from the top. */ rules: number[]; }

/** Reads the 8-bit RGBA PNG a browser canvas makes into its colours and transparency. */
function readPng(dataUrl: string): { width: number; height: number; rgb: Buffer; alpha: Buffer } {
  const png = Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
  const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
  // Depth 8, colour type 6 (RGBA), no interlacing.
  if (png[24] !== 8 || png[25] !== 6 || png[28] !== 0 || width < 1 || height < 1 || width > 1800 || height > 2500) throw new Error("unsupported picture");
  const parts: Buffer[] = [];
  for (let at = 8; at + 8 <= png.length; ) {
    const size = png.readUInt32BE(at);
    if (png.toString("latin1", at + 4, at + 8) === "IDAT") parts.push(png.subarray(at + 8, at + 8 + size));
    at += 12 + size;
  }
  const stride = width * 4;
  const raw = inflateSync(Buffer.concat(parts), { maxOutputLength: (stride + 1) * height });
  if (raw.length !== (stride + 1) * height) throw new Error("unsupported picture");
  const px = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    if (filter > 4) throw new Error("unsupported picture");
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? px[y * stride + x - 4] : 0;
      const b = y > 0 ? px[(y - 1) * stride + x] : 0;
      const c = x >= 4 && y > 0 ? px[(y - 1) * stride + x - 4] : 0;
      let add = 0;
      if (filter === 1) add = a;
      else if (filter === 2) add = b;
      else if (filter === 3) add = (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      px[y * stride + x] = (raw[y * (stride + 1) + 1 + x] + add) & 0xff;
    }
  }
  const rgb = Buffer.alloc(width * height * 3), alpha = Buffer.alloc(width * height);
  for (let i = 0; i < width * height; i++) {
    px.copy(rgb, i * 3, i * 4, i * 4 + 3);
    alpha[i] = px[i * 4 + 3];
  }
  return { width, height, rgb, alpha };
}

const esc = (s: string) =>
  s.replace(/[–—]/g, "-").replace(/[‘’]/g, "'").replace(/[^\x20-\x7e¡-ÿ]/g, "?").replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");

export function makeInkPdf(pages: InkPage[]): Buffer {
  const objs: Buffer[] = [];
  const add = (head: string, stream?: Buffer) => {
    objs.push(stream ? Buffer.concat([Buffer.from(`<< ${head} /Length ${stream.length} >>\nstream\n`, "latin1"), stream, Buffer.from("\nendstream", "latin1")]) : Buffer.from(head, "latin1"));
    return objs.length;
  };
  add("<< /Type /Catalog /Pages 2 0 R >>");
  add(""); // the page list, filled in below
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const kids: number[] = [];
  for (const page of pages) {
    const img = readPng(page.ink);
    const size = `/Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /BitsPerComponent 8 /Filter /FlateDecode`;
    const mask = add(`${size} /ColorSpace /DeviceGray`, deflateSync(img.alpha));
    const image = add(`${size} /ColorSpace /DeviceRGB /SMask ${mask} 0 R`, deflateSync(img.rgb));
    const body = [
      ...page.rules.map((top) => `0.7 G 0.5 w 25 ${PAGE_H - top} m ${PAGE_W - 25} ${PAGE_H - top} l S`),
      ...page.texts.map((t) => `BT /${t.bold ? "F2" : "F1"} ${t.size ?? 10} Tf ${t.x} ${PAGE_H - t.top} Td (${esc(t.text)}) Tj ET`),
      `q ${PAGE_W} 0 0 ${PAGE_H} 0 0 cm /Ink Do Q`,
    ].join("\n");
    const content = add("", Buffer.from(body, "latin1"));
    kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << /Ink ${image} 0 R >> >> /Contents ${content} 0 R >>`));
  }
  objs[1] = Buffer.from(`<< /Type /Pages /Count ${kids.length} /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] >>`, "latin1");

  const out: Buffer[] = [Buffer.from("%PDF-1.4\n", "latin1")];
  let at = out[0].length;
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    const whole = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`, "latin1"), o, Buffer.from("\nendobj\n", "latin1")]);
    offsets.push(at);
    at += whole.length;
    out.push(whole);
  });
  out.push(Buffer.from(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${at}\n%%EOF\n`, "latin1"));
  return Buffer.concat(out);
}
