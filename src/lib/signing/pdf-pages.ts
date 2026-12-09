/** Draws a PDF's pages on screen so signatures can be dragged onto them (browser only). */
import type { PDFDocumentProxy } from "pdfjs-dist";

async function pdfjs() {
  // The "legacy" build also runs on older phones and tablets.
  const lib = (await import("pdfjs-dist/legacy/build/pdf.mjs")) as unknown as typeof import("pdfjs-dist");
  if (!lib.GlobalWorkerOptions.workerSrc) lib.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
  return lib;
}

export interface LoadedPdf {
  doc: PDFDocumentProxy;
  /** Each page's size in points as it is seen (turned and cropped), the same measure applyMarks prints by. */
  pages: { width: number; height: number }[];
}

export async function loadPdf(bytes: Uint8Array): Promise<LoadedPdf> {
  const lib = await pdfjs();
  // pdf.js takes over the buffer it is given, so hand it a copy.
  const doc = await lib.getDocument({ data: bytes.slice() }).promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const v = (await doc.getPage(i)).getViewport({ scale: 1 });
    pages.push({ width: v.width, height: v.height });
  }
  return { doc, pages };
}

/** Draws one page into a canvas at the given width in CSS pixels. Returns a function that stops the drawing. */
export function drawPage(pdf: LoadedPdf, index: number, canvas: HTMLCanvasElement, cssWidth: number): () => void {
  let task: { cancel: () => void; promise: Promise<unknown> } | null = null;
  let stopped = false;
  void pdf.doc.getPage(index + 1).then((page) => {
    if (stopped) return;
    const scale = (cssWidth / pdf.pages[index].width) * Math.min(2, window.devicePixelRatio || 1);
    const viewport = page.getViewport({ scale });
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    task = page.render({ canvasContext: ctx, viewport });
    task.promise.catch(() => { /* cancelled by a newer drawing */ });
  }).catch(() => {});
  return () => { stopped = true; task?.cancel(); };
}
