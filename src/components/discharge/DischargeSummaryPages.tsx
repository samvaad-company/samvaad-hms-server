"use client";

/**
 * The printed discharge summary: A4 sheets with a ruled frame, the letterhead and patient details on the first page, a short
 * patient line on the others, and "Printed on / Page n of N" at the foot. Lines are measured and packed into pages so none is
 * cut in half. Colours are plain hex because the PDF is made from a picture of each sheet.
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { hospitalAddress, type HospitalSettings } from "@/components/shared/DocumentLetterhead";
import { LetterheadFooter, LetterheadHeader, parseDesign } from "@/components/shared/LetterheadDesign";
import { SHEET_H, SHEET_W } from "@/components/prescriptions/HandwritingSheet";
import { SUMMARY_SECTIONS, type SummaryContent, type SummaryFacts } from "@/types/discharge-summary";

const DECLARATION: Record<string, string> = {
  English: "The treatment, medicines and care to be taken after discharge have been explained to me in detail, and I have understood everything to my satisfaction.",
  Hindi: "मुझे छुट्टी के बाद के इलाज, दवाओं और देखभाल के बारे में विस्तार से समझाया गया है और मुझे सब कुछ संतोषजनक रूप से समझ आ गया है।",
  Gujarati: "મને રજા આપ્યા બાદની સારવાર, દવાઓ અને કાળજી બાબતે વિગતવાર સમજાવેલ છે અને મને સંતોષકારક રીતે બધું સમજાઈ ગયું છે.",
};

/** A very long paragraph is broken at spaces so it can continue on the next page. */
function chunks(line: string, size = 320): string[] {
  const out: string[] = [];
  let rest = line;
  while (rest.length > size) {
    const at = rest.lastIndexOf(" ", size);
    out.push(rest.slice(0, at > 0 ? at : size));
    rest = rest.slice(at > 0 ? at + 1 : size);
  }
  return [...out, rest];
}

function blocksOf(c: SummaryContent): ReactNode[] {
  const out: ReactNode[] = [];
  for (const s of SUMMARY_SECTIONS) {
    // Labels left blank in the examination template ("- CVS:") are not printed.
    const text = c[s.key].split("\n").filter((l) => !(s.key === "examination" && /^- [^:]+:\s*$/.test(l)));
    if (s.key === "examination" && text.at(-1)?.trim() === "Systemic examination:") text.pop();
    if (!text.join("").trim() || text.join("").trim() === "General examination and vitals:") continue;
    const lines = text.flatMap((l) => chunks(l));
    const line = (t: string, key: number) => <div key={key} style={{ paddingLeft: 34, minHeight: t ? undefined : 8, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{t}</div>;
    // The heading stays with its first line.
    out.push(<div style={{ paddingTop: 12 }}><div style={{ fontWeight: 700, textDecoration: "underline", textTransform: "uppercase", marginBottom: 2 }}>{s.title}</div>{line(lines[0], 0)}</div>);
    lines.slice(1).forEach((t, i) => out.push(line(t, i + 1)));
  }
  if (c.emergencyPhone) out.push(<div style={{ paddingTop: 18, textAlign: "center", fontWeight: 700 }}>IN CASE OF EMERGENCY CALL - {c.emergencyPhone}</div>);
  out.push(<div style={{ paddingTop: 14 }}>{DECLARATION[c.declarationLanguage] ?? DECLARATION.English}</div>);
  out.push(
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", paddingTop: 54 }}>
      <div style={{ width: 220 }}><div style={{ borderTop: "1px solid #555555", paddingTop: 3 }}>{c.medicalOfficer || "Medical Officer"}{c.medicalOfficer ? <div>Medical Officer</div> : null}</div></div>
      <div style={{ width: 200 }}><div style={{ borderTop: "1px solid #555555", paddingTop: 3 }}>Patient / relative</div></div>
      <div style={{ width: 240, textAlign: "right" }}>
        <div style={{ borderTop: "1px solid #555555", paddingTop: 3, fontWeight: 700 }}>{c.consultantName}</div>
        <div>Chief Consultant</div>
        {c.consultantQualification && <div>{c.consultantQualification}</div>}
        {c.consultantRegNo && <div>Reg. No. {c.consultantRegNo}</div>}
      </div>
    </div>,
  );
  return out;
}

function Facts({ f }: { f: SummaryFacts }) {
  const rows: [string, string][] = [
    ["Patient name", f.patientName], ["UHID", f.uhid],
    ["Age / Sex", `${f.age} years${f.gender ? ` / ${f.gender}` : ""}`], ["Admission no.", f.admissionNo],
    ["Admitted on", f.admittedOn], ["Discharged on", f.dischargedOn],
    ["Ward / bed", f.ward], ["Consultant", f.consultant],
    ["Phone", f.phone], ["Blood group", f.bloodGroup],
    ["Payer", f.payer], ["Policy no.", f.policyNumber],
    ["Admission type", f.admissionType], ["Medico-legal case", f.medicoLegal ? "Yes" : "No"],
    ["Address", f.address],
  ];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", columnGap: 18, borderBottom: "1px solid #555555", padding: "6px 0 8px", fontSize: 11.5 }}>
      {rows.filter(([, v]) => v).map(([k, v]) => (
        <div key={k} style={{ display: "flex", gap: 6, gridColumn: k === "Address" ? "1 / -1" : undefined }}>
          <b style={{ width: 108, flexShrink: 0 }}>{k}</b><span>: {v}</span>
        </div>
      ))}
    </div>
  );
}

export function DischargeSummaryPages({ hospital, facts, content, final, wrap }: {
  hospital: HospitalSettings;
  facts: SummaryFacts;
  content: SummaryContent;
  final: boolean;
  /** Puts each sheet on screen (scaled) or leaves it full size for the PDF. */
  wrap: (sheet: ReactNode, index: number) => ReactNode;
}) {
  const design = parseDesign(hospital.letterheadDesign);
  const dz = design.enabled ? design : null;
  const photo = !dz && hospital.letterheadUrl ? hospital.letterheadUrl : null;
  const top = photo ? Math.round(((hospital.letterheadTopMm ?? 45) / 297) * SHEET_H) : 24;
  const bottom = photo ? Math.round(((hospital.letterheadBottomMm ?? 25) / 297) * SHEET_H) : 20;
  const blocks = blocksOf(content);

  const head = (first: boolean) => (
    <>
      {!photo && first && (dz ? <LetterheadHeader design={dz} doctorName={facts.consultant} /> : (
        <div style={{ textAlign: "center", paddingBottom: 6 }}>
          <div style={{ fontSize: 22, fontWeight: 700 }}>{hospital.name || "Hospital"}</div>
          <div style={{ fontSize: 11 }}>{[hospitalAddress(hospital), hospital.phone, hospital.email].filter(Boolean).join("  |  ")}</div>
        </div>
      ))}
      {first ? (
        <>
          <div style={{ textAlign: "center", fontWeight: 700, fontSize: 15, letterSpacing: 1, borderTop: "1px solid #555555", padding: "5px 0 3px" }}>DISCHARGE SUMMARY</div>
          <Facts f={facts} />
        </>
      ) : (
        <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid #555555", paddingBottom: 5, fontSize: 11 }}>
          <span><b>{facts.patientName}</b> · UHID {facts.uhid}{facts.admissionNo ? ` · ${facts.admissionNo}` : ""}</span>
          <span>Consultant: {facts.consultant}</span>
        </div>
      )}
    </>
  );

  // Measure the headers and every block off screen, then fill pages.
  const measure = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<number[][]>([]);
  const [printedOn, setPrintedOn] = useState("");
  const key = JSON.stringify([content, facts, hospital.name, hospital.letterheadDesign, hospital.letterheadUrl]);
  // The design is read afresh on every render, so the effect depends on whether there is one, never on the object itself.
  const designed = dz !== null;
  useLayoutEffect(() => {
    const el = measure.current;
    if (!el) return;
    const heights = Array.from(el.children, (c) => (c as HTMLElement).offsetHeight);
    const [firstHead, nextHead, ...rest] = heights;
    const room = SHEET_H - top - bottom - (designed ? 90 : 46);
    const out: number[][] = [[]];
    let left = room - firstHead;
    rest.forEach((h, i) => {
      if (h > left && out.at(-1)!.length) { out.push([]); left = room - nextHead; }
      out.at(-1)!.push(i);
      left -= h;
    });
    setPages(out);
    setPrintedOn(new Date().toLocaleString("en-IN", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }));
  }, [key, top, bottom, designed]);

  const font = { fontFamily: "Arial, Helvetica, sans-serif", fontSize: 12.5, lineHeight: 1.45, color: "#111111", textAlign: "left" as const };
  const inner = SHEET_W - 2 * 24 - 2 * 18;

  return (
    <>
      <div aria-hidden style={{ position: "absolute", left: -99999, top: 0, width: inner, visibility: "hidden", ...font }}>
        <div ref={measure}>
          <div style={{ display: "flow-root" }}>{head(true)}</div>
          <div style={{ display: "flow-root" }}>{head(false)}</div>
          {blocks.map((b, i) => <div key={i} style={{ display: "flow-root" }}>{b}</div>)}
        </div>
      </div>
      {pages.map((indexes, p) => wrap(
        <div style={{ width: SHEET_W, height: SHEET_H, position: "relative", overflow: "hidden", background: "#ffffff", ...font }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {photo && <img src={photo} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />}
          {!final && <div style={{ position: "absolute", left: 0, right: 0, top: 520, textAlign: "center", fontSize: 150, fontWeight: 700, color: "#eeeeee", transform: "rotate(-30deg)" }}>DRAFT</div>}
          <div style={{ position: "absolute", left: 24, right: 24, top, bottom, border: "1px solid #555555", padding: "8px 18px 6px", display: "flex", flexDirection: "column" }}>
            {head(p === 0)}
            <div style={{ flex: 1, minHeight: 0 }}>{indexes.map((i) => <div key={i} style={{ display: "flow-root" }}>{blocks[i]}</div>)}</div>
            {dz && <LetterheadFooter design={dz} />}
            <div style={{ display: "flex", justifyContent: "space-between", borderTop: "1px solid #555555", paddingTop: 3, fontSize: 9.5, fontStyle: "italic" }}>
              <span>PRINTED ON : {printedOn}</span><span>PAGE {p + 1} OF {pages.length}</span>
            </div>
          </div>
        </div>,
        p,
      ))}
    </>
  );
}
