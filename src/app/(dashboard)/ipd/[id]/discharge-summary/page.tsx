"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Check, Download, Eye, Loader2, PenLine, Printer } from "lucide-react";
import { tw } from "@/lib/design-system";
import { api } from "@/lib/api/client";
import { useItem, useMutation } from "@/lib/api/hooks";
import { useBreadcrumb } from "@/lib/breadcrumb-context";
import { outputSheets } from "@/lib/sheets-pdf";
import { useHospital } from "@/components/shared/DocumentLetterhead";
import { ScaledSheet, SHEET_W } from "@/components/prescriptions/HandwritingSheet";
import { DischargeMedicines, type PrescribedAdvice } from "@/components/discharge/DischargeMedicines";
import { DischargeSummaryPages } from "@/components/discharge/DischargeSummaryPages";
import { SUMMARY_SECTIONS, type DischargeSummaryDTO, type ExtraKey, type SectionKey, type SummaryContent } from "@/types/discharge-summary";

const field = "w-full rounded-[8px] border border-[color:var(--line)] bg-[color:var(--subtle)] px-3 py-2 text-[13px] text-[color:var(--ink)] focus:outline-none focus:border-[color:var(--brand)] disabled:opacity-70";
const ghost = "inline-flex h-[36px] cursor-pointer items-center gap-2 rounded-full border border-[color:var(--line)] bg-[color:var(--surface)] px-4 text-[13px] text-[color:var(--ink)] hover:bg-[color:var(--subtle)] disabled:cursor-default disabled:opacity-50";
const solid = "inline-flex h-[36px] cursor-pointer items-center gap-2 rounded-full bg-[color:var(--brand)] px-5 text-[13px] font-medium text-white hover:bg-[color:var(--brand-hover)] disabled:cursor-default disabled:opacity-50";

const EXTRAS: [ExtraKey, string][] = [
  ["consultantName", "Chief consultant"], ["consultantQualification", "Qualification"], ["consultantRegNo", "Registration no."],
  ["medicalOfficer", "Medical officer"], ["emergencyPhone", "Emergency phone"],
];

export default function DischargeSummaryPage() {
  const { id } = useParams<{ id: string }>();
  const { item, loading } = useItem<DischargeSummaryDTO>(`/ipd/${id}/discharge-summary`);
  useBreadcrumb("/discharge-summaries", "Discharge summaries", item?.facts.patientName ?? "Summary");
  if (loading && !item) return <p className={`${tw.gutterX} pt-10 text-[14px] text-[color:var(--ink-soft)]`}>Loading…</p>;
  if (!item) return <p className={`${tw.gutterX} pt-10 text-[14px] text-[color:var(--ink-soft)]`}>Admission not found.</p>;
  return <Editor key={item.admissionId} initial={item} />;
}

function Editor({ initial }: { initial: DischargeSummaryDTO }) {
  const hospital = useHospital();
  const [doc, setDoc] = useState(initial);
  // A new summary starts with what the records say; a saved one shows exactly what was saved.
  const [content, setContent] = useState<SummaryContent>(initial.content ?? initial.suggested);
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState(initial.status === "Final" || !initial.canWrite);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const copies = useRef<HTMLDivElement>(null);
  const { run, loading, error, reset } = useMutation();
  const editable = doc.canWrite && doc.status !== "Final";
  const path = `/ipd/${doc.admissionId}/discharge-summary`;

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const set = (key: SectionKey | ExtraKey, value: string) => { reset(); setDirty(true); setContent((c) => ({ ...c, [key]: value })); };
  const append = (key: SectionKey, added: string[]) => {
    reset();
    setDirty(true);
    setContent((c) => {
      const have = c[key].split("\n").map((l) => l.trim().toLowerCase());
      const fresh = added.flatMap((a) => a.split("\n")).filter((l) => l.trim() && !have.includes(l.trim().toLowerCase()));
      return fresh.length ? { ...c, [key]: [c[key].trimEnd(), ...fresh].filter(Boolean).join("\n") } : c;
    });
  };
  const takeAdvice = (a: PrescribedAdvice) => { append("dischargeAdvice", [a.advice]); append("dietAdvice", [a.diet]); append("followUp", [a.followUp]); };
  const missing = SUMMARY_SECTIONS.filter((s) => s.required && !content[s.key].trim()).map((s) => s.title);

  function take(next: DischargeSummaryDTO | undefined) {
    if (!next) return;
    setDoc(next);
    setContent(next.content ?? next.suggested);
    setDirty(false);
    if (next.status === "Final") setPreview(true);
  }
  async function save(finalise: boolean) {
    if (finalise && !window.confirm("Finalise this discharge summary? It can't be changed afterwards unless an admin reopens it.")) return;
    try { take(await run(() => api.put<DischargeSummaryDTO>(path, { content, version: doc.version, finalise }))); } catch { /* the message is shown */ }
  }
  async function reopen() {
    try { take(await run(() => api.post<DischargeSummaryDTO>(`${path}/reopen`))); setPreview(false); } catch { /* the message is shown */ }
  }
  async function output(what: "print" | "download") {
    setBusy(true);
    setFailed(false);
    try {
      await outputSheets(what, () => Array.from(copies.current!.querySelectorAll<HTMLElement>("[data-sheet]")), `Discharge summary ${doc.facts.patientName}.pdf`);
    } catch { setFailed(true); } finally { setBusy(false); }
  }

  return (
    <>
      <div className={`${tw.gutterX} pt-5 pb-3 flex flex-wrap items-center gap-3`}>
        <Link href={`/ipd/${doc.admissionId}#discharge`} aria-label="Back to the admission" className="flex h-8 w-8 items-center justify-center rounded-full text-[color:var(--ink-soft)] hover:bg-[color:var(--subtle)]"><ArrowLeft size={18} /></Link>
        <div className="min-w-0">
          <h1 className="text-[20px] font-medium text-[color:var(--ink)]">Discharge summary · {doc.facts.patientName}</h1>
          <p className="text-[12px] text-[color:var(--ink-soft)]">{[doc.facts.uhid, doc.facts.admissionNo, `${doc.facts.age} yrs ${doc.facts.gender}`, `Admitted ${doc.facts.admittedOn}`, doc.facts.consultant].filter(Boolean).join(" · ")}</p>
        </div>
        <span className="ml-auto rounded-full border border-[color:var(--line)] px-3 py-[3px] text-[12px] text-[color:var(--ink)]">{doc.status === "Final" ? `Final · ${doc.finalisedBy}` : doc.status}</span>
      </div>

      <div className={`${tw.gutterX} mb-3 flex flex-wrap items-center gap-2`}>
        {editable && <button className={ghost} onClick={() => setPreview(!preview)}>{preview ? <><PenLine size={14} /> Write</> : <><Eye size={14} /> Preview pages</>}</button>}
        <button className={ghost} disabled={busy} onClick={() => void output("print")}><Printer size={14} /> Print</button>
        <button className={ghost} disabled={busy} onClick={() => void output("download")}><Download size={14} /> Download PDF</button>
        {doc.status === "Final" && doc.canReopen && <button className={ghost} disabled={loading} onClick={() => void reopen()}>Reopen to correct</button>}
        {busy && <span className="text-[12px] text-[color:var(--ink-soft)]">Preparing the PDF…</span>}
        {failed && <span className="text-[12px] text-[#ff0004]">The PDF could not be made. Try again.</span>}
      </div>

      {!preview && (
        <div className={`${tw.gutterX} mb-[30px] flex flex-col gap-3`}>
          <p className="rounded-[8px] bg-[color:var(--brand-soft)] px-3 py-2 text-[12px] text-[color:var(--ink)]">
            Parts marked <b>From records</b> are filled from the chart: check them. Parts marked <b>Doctor writes</b> need your judgement. The patient and admission details are added to the top automatically.
          </p>
          {SUMMARY_SECTIONS.filter((s) => s.key !== "dischargeAdvice").map((s) => (
            <section key={s.key} className={`${tw.surface.card} ${tw.radius.card} p-4`}>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <label htmlFor={s.key} className="text-[13px] font-medium text-[color:var(--ink)]">{s.title}{s.required ? " *" : ""}</label>
                <span className="rounded-full bg-[color:var(--subtle)] px-2 py-[1px] text-[11px] text-[color:var(--ink-soft)]">{s.from === "records" ? "From records" : s.from === "doctor" ? "Doctor writes" : "Records + doctor"}</span>
                {editable && doc.suggested[s.key] && doc.suggested[s.key] !== content[s.key] && (
                  <button type="button" className="ml-auto cursor-pointer text-[12px] text-[color:var(--brand)] hover:underline"
                    onClick={() => set(s.key, content[s.key].trim() ? `${content[s.key].trim()}\n${doc.suggested[s.key]}` : doc.suggested[s.key])}>
                    {content[s.key].trim() ? "Add from records" : "Fill from records"}
                  </button>
                )}
              </div>
              {s.key === "dischargeTreatment" && editable && (
                <DischargeMedicines patientId={doc.patientId} current={content.dischargeTreatment} onAdd={(l) => append("dischargeTreatment", l)} onAdvice={takeAdvice} />
              )}
              <textarea id={s.key} rows={s.rows} maxLength={8000} disabled={!editable} value={content[s.key]} onChange={(e) => set(s.key, e.target.value)} className={field} />
              {s.key === "dischargeTreatment" && (
                <>
                  <label htmlFor="dischargeAdvice" className="mt-3 mb-2 block text-[13px] font-medium text-[color:var(--ink)]">Advice on discharge *</label>
                  <textarea id="dischargeAdvice" rows={6} maxLength={8000} disabled={!editable} value={content.dischargeAdvice} onChange={(e) => set("dischargeAdvice", e.target.value)} className={field} />
                </>
              )}
            </section>
          ))}
          <section className={`${tw.surface.card} ${tw.radius.card} grid gap-3 p-4 sm:grid-cols-3`}>
            {EXTRAS.map(([key, label]) => (
              <label key={key} className="text-[12px] text-[color:var(--ink-soft)]">{label}
                <input disabled={!editable} maxLength={200} value={content[key]} onChange={(e) => set(key, e.target.value)} className={`${field} mt-1`} />
              </label>
            ))}
            <label className="text-[12px] text-[color:var(--ink-soft)]">Patient declaration language
              <select disabled={!editable} value={content.declarationLanguage} onChange={(e) => set("declarationLanguage", e.target.value)} className={`${field} mt-1`}>
                {["English", "Hindi", "Gujarati"].map((l) => <option key={l}>{l}</option>)}
              </select>
            </label>
          </section>
        </div>
      )}

      <div ref={copies} className={preview ? `${tw.gutterX} mb-[30px] flex flex-col gap-4` : undefined}
        aria-hidden={!preview} style={preview ? undefined : { position: "absolute", left: -99999, top: 0, width: SHEET_W }}>
        <DischargeSummaryPages hospital={hospital} facts={doc.facts} content={content} final={doc.status === "Final"}
          wrap={(sheet, i) => preview
            ? <ScaledSheet key={i} maxWidth={760}><div data-sheet>{sheet}</div></ScaledSheet>
            : <div key={i} data-sheet>{sheet}</div>} />
      </div>

      {editable && (
        <div className="sticky bottom-0 z-30 border-t border-[color:var(--line)] bg-[color:var(--surface)]/95 backdrop-blur-sm">
          <div className={`${tw.gutterX} flex flex-wrap items-center justify-end gap-3 py-3`}>
            {error ? <span className="text-[12px] text-[#ff0004]">{error.message}</span> : missing.length > 0 ? <span className="text-[12px] text-[#ff9000]">To finalise, fill: {missing.join(", ")}.</span> : null}
            <button className={ghost} disabled={loading} onClick={() => void save(false)}>{loading && <Loader2 size={14} className="animate-spin" />} Save draft</button>
            <button className={solid} disabled={loading || missing.length > 0} onClick={() => void save(true)}><Check size={14} /> Finalise</button>
          </div>
        </div>
      )}
      {!editable && error && <p className={`${tw.gutterX} pb-4 text-[12px] text-[#ff0004]`}>{error.message}</p>}
    </>
  );
}
