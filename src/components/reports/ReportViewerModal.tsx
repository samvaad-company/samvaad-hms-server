"use client";

/**
 * One lab or radiology report: view, download and print it, and (for report handlers) check its text against the original.
 *
 * Once the text is checked the report shows as the PDF made from it, with the original a click away. Until then the original is shown,
 * as it was before reports had text.
 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Download, Loader2, Printer, PencilLine, RefreshCw, Check } from "lucide-react";
import { api } from "@/lib/api/client";
import { Modal } from "@/components/shared/Modal";
import type { LabReportFileDTO, ReportTextDTO } from "@/types/api";
import type { ReportKind } from "@/lib/report-path";

type View = "text" | "original";

const BUTTON = "flex items-center gap-2 text-[13px] font-normal border px-4 py-[8px] rounded-full transition-colors disabled:opacity-50";
const PLAIN = `${BUTTON} text-[color:var(--ink-soft)] border-[color:var(--line)] hover:bg-[color:var(--subtle)]`;
const OUTLINE = `${BUTTON} text-[color:var(--brand)] border-[color:var(--brand)] hover:bg-[color:var(--brand-soft)]`;
const SOLID = `${BUTTON} text-white bg-[color:var(--brand)] border-[color:var(--brand)] hover:bg-[color:var(--brand-hover)]`;

/** The file through the HMS (not the storage link), so it can be saved under its name and printed. */
async function fetchFile(kind: ReportKind, testId: number, as: View): Promise<Blob> {
  const res = await fetch(`/api/${kind}/${testId}/report-file?as=${as}`, { credentials: "same-origin" });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new Error(body?.error?.message ?? "The report could not be fetched.");
  }
  return res.blob();
}

function save(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Opens the print dialog for one file, from a hidden frame so no pop-up is needed. */
function print(blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const frame = document.createElement("iframe");
  frame.setAttribute("data-report-print", "");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  const go = () => { frame.contentWindow?.focus(); frame.contentWindow?.print(); };
  frame.onload = () => {
    const img = frame.contentDocument?.querySelector("img[data-report]") as HTMLImageElement | null;
    if (img && !img.complete) img.onload = go;
    else go();
  };
  if (blob.type.startsWith("image/")) frame.srcdoc = `<style>body{margin:0}img{max-width:100%;max-height:100vh}</style><img data-report src="${url}">`;
  else frame.src = url;
  // Kept while the dialog may still be open; the one before is dropped now.
  document.querySelectorAll("iframe[data-report-print]").forEach((f) => f.remove());
  document.body.appendChild(frame);
  setTimeout(() => URL.revokeObjectURL(url), 10 * 60_000);
}

function Original({ file, height }: { file: LabReportFileDTO; height: number | string }) {
  return file.fileName.toLowerCase().endsWith(".pdf") ? (
    <iframe src={file.fileUrl} title="Original report" className="w-full rounded-[8px] border border-[color:var(--line)]" style={{ height }} />
  ) : (
    <div className="overflow-auto rounded-[8px] border border-[color:var(--line)]" style={{ maxHeight: height }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={file.fileUrl} alt="Original report" className="w-full object-contain" />
    </div>
  );
}

export function ReportViewerModal({ kind, testId, testName, patient, onClose }: {
  kind: ReportKind;
  testId: number;
  testName: string;
  /** Who it is for, shown above the report. */
  patient: ReactNode;
  onClose: () => void;
}) {
  const [file, setFile] = useState<LabReportFileDTO | null>(null);
  const [text, setText] = useState<ReportTextDTO | null>(null);
  const [view, setView] = useState<View>("original");
  const [reviewing, setReviewing] = useState(false);
  const [draft, setDraft] = useState("");
  const [compared, setCompared] = useState(false);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const take = useCallback((t: ReportTextDTO) => {
    setText(t);
    setDraft(t.text);
    setCompared(false);
    setView(t.pdfReady ? "text" : "original");
  }, []);

  useEffect(() => {
    let live = true;
    Promise.all([api.get<LabReportFileDTO>(`/${kind}/${testId}/report`), api.get<ReportTextDTO>(`/${kind}/${testId}/report-text`)])
      .then(([f, t]) => {
        if (!live) return;
        setFile(f);
        take(t);
        // Someone who checks reports lands on the check while it is still waiting.
        setReviewing(t.canEdit && t.state === "draft");
      })
      .catch((e: Error) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [kind, testId, take]);

  const version = text?.pdfReady ? text.version : null;
  useEffect(() => {
    if (version == null) return;
    let live = true;
    let url: string | null = null;
    fetchFile(kind, testId, "text")
      .then((blob) => { if (live) { url = URL.createObjectURL(blob); setPdfUrl(url); } })
      .catch((e: Error) => { if (live) setError(e.message); });
    return () => { live = false; if (url) URL.revokeObjectURL(url); setPdfUrl(null); };
  }, [kind, testId, version]);

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label);
    setError(null);
    try { await fn(); }
    catch (e) { setError(e instanceof Error ? e.message : "Something went wrong"); }
    finally { setBusy(null); }
  }

  const shown: View = text?.pdfReady ? view : "original";
  const output = (how: "download" | "print") => run(how, async () => {
    const blob = await fetchFile(kind, testId, shown);
    if (how === "print") print(blob);
    else save(blob, shown === "text" ? `${file!.fileName.replace(/\.[^.]*$/, "")}.pdf` : file!.fileName);
  });

  const saveText = (checked: boolean) => run(checked ? "check" : "save", async () => {
    const t = await api.put<ReportTextDTO>(`/${kind}/${testId}/report-text`, { text: draft, checked, version: text!.version });
    take(t);
    if (checked) setReviewing(false);
  });

  const readAgain = () => {
    if (text && text.text && !window.confirm("Read the file again? This replaces the text below, including any corrections.")) return;
    void run("read", async () => take(await api.post<ReportTextDTO>(`/${kind}/${testId}/report-text`)));
  };

  const spinner = (label: string, icon: ReactNode) => (busy === label ? <Loader2 size={14} className="animate-spin" /> : icon);

  return (
    <Modal
      open
      onClose={onClose}
      title={`${reviewing ? "Check report text" : "Report"} — ${testName}`}
      width={reviewing ? 1180 : 760}
      footer={
        reviewing ? (
          <>
            <button onClick={readAgain} disabled={!!busy} className={`${PLAIN} sm:mr-auto`}>{spinner("read", <RefreshCw size={14} />)} Read file again</button>
            <button onClick={() => { setReviewing(false); setDraft(text?.text ?? ""); }} disabled={!!busy} className={PLAIN}>Back to report</button>
            <button onClick={() => saveText(false)} disabled={!!busy} className={OUTLINE}>{spinner("save", null)} Save draft</button>
            <button onClick={() => saveText(true)} disabled={!!busy || !compared || !draft.trim()} className={SOLID}>{spinner("check", <Check size={14} />)} Mark as checked</button>
          </>
        ) : (
          <>
            {file && text?.canEdit && (
              <button onClick={() => setReviewing(true)} className={`${PLAIN} sm:mr-auto`}><PencilLine size={14} /> {text.state === "checked" ? "Edit text" : "Check text"}</button>
            )}
            {file && <button onClick={() => output("print")} disabled={!!busy} className={OUTLINE}>{spinner("print", <Printer size={14} />)} Print</button>}
            {file && <button onClick={() => output("download")} disabled={!!busy} className={OUTLINE}>{spinner("download", <Download size={14} />)} Download</button>}
            <button onClick={onClose} className={PLAIN}>Close</button>
          </>
        )
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-[13px] font-light text-[color:var(--ink-soft)]">
          {patient}
          {file?.uploadedBy && <> · Uploaded by <span className="font-normal text-[color:var(--ink)]">{file.uploadedBy}</span></>}
          {file?.uploadedAt && <> · {file.uploadedAt}</>}
        </p>
        {file?.note && <div className="text-[13px] font-normal text-[color:var(--ink)] bg-[color:var(--subtle)] rounded-[8px] px-3 py-2">{file.note}</div>}
        {error && <div role="alert" className="text-[13px] text-[#ff0004] bg-[#ffe9e9] rounded-[8px] px-3 py-2">{error}</div>}
        {!(file && text) && !error && (
          <div className="flex items-center justify-center py-16 text-[color:var(--ink-soft)]"><Loader2 size={20} className="animate-spin" /></div>
        )}

        {file && text && reviewing && (
          <>
            {text.note && <div className="text-[13px] text-[#8a5a00] bg-[#fff4dc] rounded-[8px] px-3 py-2">{text.note}</div>}
            {text.unprintable && <div className="text-[13px] text-[#8a5a00] bg-[#fff4dc] rounded-[8px] px-3 py-2">The PDF can&apos;t print these characters: {text.unprintable}. While they are in the text, the original is shown instead.</div>}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1 min-w-0">
                <span className="text-[11px] font-medium text-[color:var(--ink-soft)] uppercase tracking-wider">Original</span>
                <Original file={file} height="52vh" />
              </div>
              <label className="flex flex-col gap-1 min-w-0">
                <span className="text-[11px] font-medium text-[color:var(--ink-soft)] uppercase tracking-wider">Text{text.state === "checked" ? " (checked)" : " (not checked)"}</span>
                <textarea
                  value={draft}
                  onChange={(e) => { setDraft(e.target.value); setCompared(false); }}
                  wrap="off"
                  spellCheck={false}
                  placeholder="No text yet. Type it from the original."
                  className="w-full resize-none rounded-[8px] border border-[color:var(--line)] bg-[color:var(--surface)] text-[color:var(--ink)] p-3 font-mono text-[12px] leading-[1.45] whitespace-pre overflow-auto"
                  style={{ height: "52vh" }}
                />
              </label>
            </div>
            <label className="flex items-start gap-2 text-[13px] text-[color:var(--ink)] cursor-pointer">
              <input type="checkbox" checked={compared} onChange={(e) => setCompared(e.target.checked)} className="mt-[3px]" />
              I have compared every value, unit and finding with the original.
            </label>
          </>
        )}

        {file && text && !reviewing && (
          <>
            {text.pdfReady ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex rounded-full border border-[color:var(--line)] p-[2px]" role="group" aria-label="Which copy">
                  {(["text", "original"] as const).map((v) => (
                    <button key={v} onClick={() => setView(v)} aria-pressed={view === v} className={`text-[12px] px-3 py-[4px] rounded-full ${view === v ? "bg-[color:var(--brand)] text-white" : "text-[color:var(--ink-soft)]"}`}>
                      {v === "text" ? "Report" : "Original"}
                    </button>
                  ))}
                </div>
                <span className="text-[12px] text-[color:var(--ink-soft)]">Text checked by {text.checkedBy} · {text.checkedAt}</span>
              </div>
            ) : (
              <p className="text-[12px] text-[color:var(--ink-soft)]">
                {text.state === "checked" ? "The checked text has characters the PDF can't print, so the original is shown."
                  : text.state === "draft" ? "The report's text has not been checked yet, so the original is shown."
                  : "Showing the original."}
              </p>
            )}
            {shown === "original" ? <Original file={file} height={480} />
              : pdfUrl ? <iframe src={pdfUrl} title="Report" className="w-full rounded-[8px] border border-[color:var(--line)]" style={{ height: 480 }} />
              : <div className="flex items-center justify-center py-16 text-[color:var(--ink-soft)]"><Loader2 size={20} className="animate-spin" /></div>}
          </>
        )}
      </div>
    </Modal>
  );
}
