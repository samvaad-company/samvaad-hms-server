/**
 * The PDF made from a report's checked text: hospital header, patient and test details, the text in a fixed-width font (so columns
 * stay in line), and who checked it. The built-in PDF fonts hold Western European characters only; text with anything else (Hindi,
 * Gujarati, some symbols) is never printed with gaps or "?" — the caller offers the original instead.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

/** Characters with an exact plain spelling. Nothing here may change what a result means. */
const SPELLED: Record<string, string> = {
  "₹": "Rs.", "≤": "<=", "≥": ">=", "μ": "µ", "→": "->", "≈": "~", "−": "-", "‐": "-", "‑": "-", "‒": "-", "′": "'", "″": "\"",
  "⁄": "/", "∶": ":", "∙": "·", "⋅": "·", "ﬁ": "fi", "ﬂ": "fl",
};
const SUPERSCRIPT: Record<string, string> = { "⁰": "0", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9", "⁻": "-", "⁺": "+" };
/** What the built-in fonts can draw. */
const DRAWABLE = /^[\n\x20-\x7e -ÿ€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]$/;

const plain = (s: string): string =>
  s.replace(/\r\n?/g, "\n").replace(/\t/g, "    ").replace(/[​-‍﻿­]/g, "").replace(/[ -   　]/g, " ")
    // 10⁶ must not come out as 106.
    .replace(/[⁰⁴⁵⁶⁷⁸⁹⁻⁺][⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]*/g, (run) => `^${[...run].map((c) => SUPERSCRIPT[c] ?? ({ "¹": "1", "²": "2", "³": "3" }[c] ?? c)).join("")}`)
    .replace(/[₹≤≥μ→≈−‐‑‒′″⁄∶∙⋅ﬁﬂ]/g, (c) => SPELLED[c]);

/** The distinct characters that would be lost, so the person checking can be told. */
export const unprintableChars = (text: string): string => [...new Set([...plain(text)].filter((c) => !DRAWABLE.test(c)))].slice(0, 20).join(" ");

export interface ReportPdfData {
  hospital: { name: string; lines: string[] };
  title: string;
  /** Two columns of "label: value". Empty values are left out. */
  details: [string, string][];
  remarks: string;
  text: string;
  checked: string;
  footer: string;
}

const W = 595, H = 842, M = 40, BOTTOM = 62;
const INK = rgb(0.1, 0.1, 0.12), SOFT = rgb(0.38, 0.4, 0.44), LINE = rgb(0.75, 0.77, 0.8);

function wrapWords(s: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const para of s.split("\n")) {
    let line = "";
    for (let word of para.split(/\s+/).filter(Boolean)) {
      while (font.widthOfTextAtSize(word, size) > width) {
        let n = word.length - 1;
        while (n > 1 && font.widthOfTextAtSize(word.slice(0, n), size) > width) n--;
        if (line) { out.push(line); line = ""; }
        out.push(word.slice(0, n));
        word = word.slice(n);
      }
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= width) line = next;
      else { out.push(line); line = word; }
    }
    out.push(line);
  }
  return out;
}

export async function makeReportPdf(d: ReportPdfData): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const mono = await doc.embedFont(StandardFonts.Courier);
  // The header details come from the hospital's own records; anything the font lacks there becomes "?" rather than stopping the report.
  const safe = (s: string) => [...plain(s)].map((c) => (DRAWABLE.test(c) ? c : "?")).join("");

  let page: PDFPage = doc.addPage([W, H]);
  let y = H - M;
  const room = (needed: number) => { if (y - needed < BOTTOM) { page = doc.addPage([W, H]); y = H - M; } };
  const rule = () => { room(10); page.drawLine({ start: { x: M, y: y - 3 }, end: { x: W - M, y: y - 3 }, thickness: 0.7, color: LINE }); y -= 12; };
  const write = (s: string, o: { size?: number; font?: PDFFont; color?: typeof INK; center?: boolean } = {}) => {
    const size = o.size ?? 9.5, font = o.font ?? regular;
    for (const line of wrapWords(safe(s), font, size, W - 2 * M)) {
      room(size * 1.4);
      const x = o.center ? (W - font.widthOfTextAtSize(line, size)) / 2 : M;
      page.drawText(line, { x, y: y - size, size, font, color: o.color ?? INK });
      y -= size * 1.4;
    }
  };

  write(d.hospital.name, { size: 16, font: bold, center: true });
  for (const line of d.hospital.lines.filter(Boolean)) write(line, { size: 8.5, color: SOFT, center: true });
  rule();
  write(d.title, { size: 12, font: bold, center: true });
  y -= 6;

  const details = d.details.filter(([, v]) => v.trim());
  const col = (W - 2 * M) / 2;
  for (let i = 0; i < details.length; i += 2) {
    const cells = details.slice(i, i + 2).map(([label, value]) => {
      const head = `${label}: `;
      const indent = bold.widthOfTextAtSize(head, 9);
      return { head, indent, lines: wrapWords(safe(value), regular, 9, col - indent - 8) };
    });
    const rows = Math.max(...cells.map((c) => c.lines.length));
    room(rows * 12.5);
    cells.forEach((c, k) => {
      const x = M + k * col;
      page.drawText(c.head, { x, y: y - 9, size: 9, font: bold, color: SOFT });
      c.lines.forEach((line, n) => page.drawText(line, { x: x + c.indent, y: y - 9 - n * 12.5, size: 9, font: regular, color: INK }));
    });
    y -= rows * 12.5 + 1;
  }
  rule();

  // Courier is 0.6 em wide: pick the largest size at which the longest line still fits, so a table is not broken across lines.
  const lines = [...plain(d.text).split("\n")].map((l) => l.trimEnd());
  const longest = Math.max(1, ...lines.map((l) => l.length));
  const size = Math.max(6.5, Math.min(9.5, (W - 2 * M) / (longest * 0.6)));
  const columns = Math.floor((W - 2 * M) / (size * 0.6));
  for (const line of lines) {
    let rest = line;
    do {
      room(size * 1.35);
      page.drawText(safe(rest.slice(0, columns)), { x: M, y: y - size, size, font: mono, color: INK });
      y -= size * 1.35;
      rest = rest.slice(columns);
    } while (rest);
  }

  if (d.remarks.trim()) {
    y -= 8;
    write("Remarks", { size: 9.5, font: bold });
    write(d.remarks);
  }
  y -= 8;
  rule();
  write(d.checked, { size: 8.5, color: SOFT });

  const pages = doc.getPages();
  pages.forEach((p, i) => {
    wrapWords(safe(d.footer), regular, 7.5, W - 2 * M - 70).slice(0, 3).forEach((line, n) => p.drawText(line, { x: M, y: 40 - n * 9.5, size: 7.5, font: regular, color: SOFT }));
    p.drawText(`Page ${i + 1} of ${pages.length}`, { x: W - M - 55, y: 40, size: 7.5, font: regular, color: SOFT });
  });
  return Buffer.from(await doc.save());
}

/**
 * The typed copy with the original's own pages after it, for a patient who gets one file. Null when the original can't be added
 * faithfully (password protected, or a picture format PDFs don't hold): the caller then hands over the original alone.
 */
export async function appendOriginal(typed: Buffer, original: { data: Buffer; mimeType: string }): Promise<Buffer | null> {
  try {
    const doc = await PDFDocument.load(typed);
    if (original.data.subarray(0, 5).toString("latin1") === "%PDF-") {
      const source = await PDFDocument.load(original.data);
      for (const p of await doc.copyPages(source, source.getPageIndices())) doc.addPage(p);
    } else {
      const png = original.data[0] === 0x89 && original.data[1] === 0x50;
      const jpg = original.data[0] === 0xff && original.data[1] === 0xd8;
      if (!png && !jpg) return null;
      const image = png ? await doc.embedPng(original.data) : await doc.embedJpg(original.data);
      const fit = image.scaleToFit(W - 2 * M, H - 2 * M);
      doc.addPage([W, H]).drawImage(image, { x: (W - fit.width) / 2, y: H - M - fit.height, width: fit.width, height: fit.height });
    }
    return Buffer.from(await doc.save());
  } catch {
    return null;
  }
}
