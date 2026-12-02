/** Fixed-size sheet elements to a PDF, one full A4 page each. Nothing leaves the browser. */
export async function sheetsToPdf(sheets: HTMLElement[]): Promise<Blob> {
  const [{ default: html2canvas }, { PDFDocument }] = await Promise.all([import("html2canvas"), import("pdf-lib")]);
  const doc = await PDFDocument.create();
  for (const sheet of sheets) {
    const shot = await html2canvas(sheet, { scale: 2, backgroundColor: "#ffffff", useCORS: true, logging: false });
    const image = await doc.embedJpg(shot.toDataURL("image/jpeg", 0.92));
    doc.addPage([595.28, 841.89]).drawImage(image, { x: 0, y: 0, width: 595.28, height: 841.89 });
  }
  return new Blob([(await doc.save()) as BlobPart], { type: "application/pdf" });
}

/** Opens the PDF for printing, or saves it. The print window opens at once, while the click still counts, so it isn't blocked. */
export async function outputSheets(what: "print" | "download", sheets: () => HTMLElement[], fileName: string): Promise<void> {
  const win = what === "print" ? window.open("", "_blank") : null;
  try {
    const url = URL.createObjectURL(await sheetsToPdf(sheets()));
    if (win) win.location.href = url;
    else {
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      a.click();
    }
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) {
    win?.close();
    throw error;
  }
}
