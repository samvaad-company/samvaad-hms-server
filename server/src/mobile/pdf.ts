/**
 * A very small PDF writer for the patient app's receipts and half prescriptions (the app has no PDF code of its own).
 *
 * Text only, A4, the built-in Helvetica fonts. Those fonts carry Western European characters only, so anything else (Hindi, Gujarati,
 * the rupee sign) cannot be drawn: the rupee sign is written "Rs." and other characters become "?". Callers therefore ask for the English
 * wording when they make a PDF. No library and no network: the bytes are built here.
 */

export interface PdfLine {
  text: string;
  /** Point size (default 10). */
  size?: number;
  bold?: boolean;
  /** Left indent in points. */
  indent?: number;
  /** Extra space above, in points. */
  before?: number;
  /** Draw a thin rule under the line. */
  rule?: boolean;
  align?: "left" | "center" | "right";
}

const PAGE_W = 595, PAGE_H = 842, MARGIN = 48;

const latin = (s: string): string =>
  s.replace(/₹/g, "Rs.").replace(/[–—]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/•/g, "-").replace(/ /g, " ")
    .replace(/[^\x20-\x7e¡-ÿ]/g, "?");

const esc = (s: string) => latin(s).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");

/** Rough width of a string in points for Helvetica (an average glyph is about 0.5 em; bold a little more). */
const width = (s: string, size: number, bold: boolean) => latin(s).length * size * (bold ? 0.56 : 0.52);

function wrap(text: string, size: number, bold: boolean, maxW: number): string[] {
  const out: string[] = [];
  for (const para of latin(text).split(/\r?\n/)) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (width(next, size, bold) <= maxW || !line) line = next;
      else { out.push(line); line = word; }
    }
    out.push(line);
  }
  return out;
}

export function makePdf(lines: PdfLine[]): Buffer {
  type Op = { y: number; x: number; size: number; bold: boolean; text: string; rule?: boolean; w: number };
  const pages: Op[][] = [[]];
  let y = PAGE_H - MARGIN;
  for (const l of lines) {
    const size = l.size ?? 10;
    const bold = l.bold === true;
    const x0 = MARGIN + (l.indent ?? 0);
    const maxW = PAGE_W - MARGIN - x0;
    y -= l.before ?? 0;
    for (const part of wrap(l.text, size, bold, maxW)) {
      if (y - size < MARGIN) { pages.push([]); y = PAGE_H - MARGIN; }
      const w = width(part, size, bold);
      const x = l.align === "center" ? (PAGE_W - w) / 2 : l.align === "right" ? PAGE_W - MARGIN - w : x0;
      pages[pages.length - 1].push({ y: y - size, x, size, bold, text: part, w });
      y -= size * 1.35;
    }
    if (l.rule) { pages[pages.length - 1].push({ y: y + 2, x: MARGIN, size: 0, bold: false, text: "", rule: true, w: PAGE_W - 2 * MARGIN }); y -= 4; }
  }

  const objs: string[] = [];
  const add = (s: string) => { objs.push(s); return objs.length; };
  add("<< /Type /Catalog /Pages 2 0 R >>");
  add(""); // pages, filled in below
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const kids: number[] = [];
  for (const ops of pages) {
    const body = ops.map((o) => o.rule
      ? `0.7 G 0.5 w ${o.x} ${o.y.toFixed(1)} m ${o.x + o.w} ${o.y.toFixed(1)} l S`
      : `BT /${o.bold ? "F2" : "F1"} ${o.size} Tf ${o.x.toFixed(1)} ${o.y.toFixed(1)} Td (${esc(o.text)}) Tj ET`).join("\n");
    const content = add(`<< /Length ${Buffer.byteLength(body, "latin1")} >>\nstream\n${body}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${content} 0 R >>`));
  }
  objs[1] = `<< /Type /Pages /Count ${kids.length} /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] >>`;

  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => { offsets.push(Buffer.byteLength(out, "latin1")); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}
