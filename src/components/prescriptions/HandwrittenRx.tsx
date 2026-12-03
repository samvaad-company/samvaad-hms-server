"use client";

/** A saved handwritten prescription: its pages on the letterhead, with print and PDF download. */
import { useRef, useState } from "react";
import { Download, Printer } from "lucide-react";
import { outputSheets } from "@/lib/sheets-pdf";
import { tw } from "@/lib/design-system";
import { useHospital } from "@/components/shared/DocumentLetterhead";
import { HandwritingSheet, ScaledSheet, SHEET_W, type SheetInfo } from "@/components/prescriptions/HandwritingSheet";
import type { DoctorDTO, PrescriptionDTO } from "@/types/api";

export function HandwrittenRx({ rx, doctor }: { rx: PrescriptionDTO; doctor: DoctorDTO | null }) {
  const hospital = useHospital();
  const copies = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const ink = rx.ink;
  if (!ink) return <p className="text-[13px] text-[color:var(--ink-soft)]">The handwritten pages could not be loaded.</p>;

  const when = rx.createdAt ? new Date(rx.createdAt) : new Date();
  const info: SheetInfo = {
    patientName: rx.patientName,
    patientAge: rx.patientAge,
    gender: rx.patient?.gender,
    uhid: rx.patient?.code,
    allergies: rx.patient?.allergies,
    doctorName: rx.doctor,
    doctorLine: doctor?.specialty,
    dateText: `${String(when.getDate()).padStart(2, "0")}/${String(when.getMonth() + 1).padStart(2, "0")}/${when.getFullYear()}`,
    rxNumber: rx.rxNumber,
  };
  const sheet = (src: string, i: number) => (
    <HandwritingSheet hospital={hospital} info={info} paper={ink.paper} page={i + 1} pages={ink.pages.length}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={`Handwriting, page ${i + 1}`} style={{ width: "100%", height: "100%" }} />
    </HandwritingSheet>
  );

  async function output(what: "print" | "download") {
    setBusy(true);
    setFailed(false);
    try {
      await outputSheets(what, () => Array.from(copies.current!.children) as HTMLElement[], `Prescription ${rx.rxNumber}.pdf`);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const button = "inline-flex h-[36px] cursor-pointer items-center gap-2 rounded-full px-4 text-[13px] disabled:opacity-50";
  return (
    <section aria-label="Handwritten prescription" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={busy} onClick={() => void output("print")} className={`${button} border border-[color:var(--line)] bg-[color:var(--surface)] text-[color:var(--ink)]`}><Printer size={14} /> Print</button>
        <button disabled={busy} onClick={() => void output("download")} className={`${button} bg-[color:var(--brand)] font-medium text-white`}><Download size={14} /> Download PDF</button>
        {busy && <span className="text-[12px] text-[color:var(--ink-soft)]">Preparing…</span>}
        {failed && <span className="text-[12px] text-[#ff0004]">The PDF could not be made. Try again.</span>}
      </div>
      <div className={`${tw.surface.card} ${tw.radius.card} flex flex-col gap-4 p-3`}>
        {ink.pages.map((src, i) => <ScaledSheet key={i} maxWidth={760}>{sheet(src, i)}</ScaledSheet>)}
      </div>
      {/* Full-size copies the PDF is made from. */}
      <div ref={copies} aria-hidden style={{ position: "absolute", left: -99999, top: 0, width: SHEET_W }}>
        {ink.pages.map((src, i) => <div key={i}>{sheet(src, i)}</div>)}
      </div>
    </section>
  );
}
