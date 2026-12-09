"use client";

/**
 * The OT sheets as pages, laid out like the hospital's paper forms. What is filled in prints in place; what isn't prints
 * as an empty line or box to write on. Rendered off-screen and handed to the print dialog (choose Save as PDF there).
 */
import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { api } from "@/lib/api/client";
import { printElement } from "@/lib/print";
import { hospitalAddress, useHospital, type HospitalSettings } from "@/components/shared/DocumentLetterhead";
import { dmy, primaryBtn, stampShort } from "@/components/mrd/shared";
import { CONSENT_LANGUAGES, LANGUAGE_TAG, type ConsentLanguage } from "@/types/consent-catalog";
import type { ConsentDocumentDTO } from "@/types/api";
import {
  CHART_ROWS, CHECKLIST_DOC, CHECKLIST_SECTIONS, OT_CONSENT_LABELS, OT_SIGNOFFS, checkOf, fieldKey, valueOf,
  type OtChartColumn, type OtFileDTO, type OtSheetId,
} from "@/types/ot-sheets";

const FONT = "Arial, 'Noto Sans', 'Noto Sans Devanagari', 'Noto Sans Gujarati', 'Nirmala UI', sans-serif";
const border = "1px solid #000";
const cell: CSSProperties = { border, padding: "3px 6px", verticalAlign: "top" };
const table: CSSProperties = { width: "100%", borderCollapse: "collapse" };

const str = (file: OtFileDTO, sheet: OtSheetId, id: string) => String(valueOf(file, fieldKey(sheet, id)) ?? "");
const list = (file: OtFileDTO, sheet: OtSheetId, id: string) => (valueOf(file, fieldKey(sheet, id)) as string[] | undefined) ?? [];
const ticked = (file: OtFileDTO, sheet: OtSheetId, id: string) => valueOf(file, fieldKey(sheet, id)) === true;
const date = (iso: string) => (iso ? dmy(iso) : "");
const ageSex = (f: OtFileDTO) => [f.patient.age != null ? `${f.patient.age} y` : "", f.patient.sex].filter(Boolean).join(" / ");
const uhidIpd = (f: OtFileDTO) => [f.patient.uhid, f.patient.ipdNo].filter(Boolean).join(" / ");

/** A value on a ruled line. */
function Line({ label, value, grow = 1 }: { label: string; value?: ReactNode; grow?: number }) {
  return (
    <div style={{ display: "flex", gap: 6, flex: grow, minWidth: 0, alignItems: "flex-end" }}>
      <b style={{ whiteSpace: "nowrap" }}>{label} :</b>
      <span style={{ flex: 1, borderBottom: "1px solid #555", minHeight: 16 }}>{value}</span>
    </div>
  );
}
const Row = ({ children, mt = 10 }: { children: ReactNode; mt?: number }) => <div style={{ display: "flex", gap: 20, marginTop: mt }}>{children}</div>;

/** "SA / GA / LA" with the chosen ones boxed, as one would circle them. */
function Pick({ options, value }: { options: readonly string[]; value: string | string[] }) {
  const on = Array.isArray(value) ? value : [value];
  return <>{options.map((o, i) => <span key={o}>{i > 0 && " / "}<span style={on.includes(o) ? { border: "1.5px solid #000", borderRadius: 8, padding: "0 4px", fontWeight: 700 } : undefined}>{o}</span></span>)}</>;
}
const Tick = ({ on, children }: { on: boolean; children: ReactNode }) => <div>{on ? "☑" : "☐"} {children}</div>;

function Signed({ file, id }: { file: OtFileDTO; id: string }) {
  const s = file.signoffs[id];
  return s ? <span>Signed electronically by {s.by}, {stampShort(s.at)}</span> : null;
}

function HospitalLine({ hospital, file }: { hospital: HospitalSettings; file: OtFileDTO }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 9, color: "#333", marginBottom: 6 }}>
      <span><b>{hospital.name}</b>{hospitalAddress(hospital) ? ` · ${hospitalAddress(hospital)}` : ""}</span>
      <span style={{ whiteSpace: "nowrap" }}>{file.fileNo} · {file.patient.ipdNo}</span>
    </div>
  );
}

// ── OT patient checklist ─────────────────────────────────────────────────────

function Checklist({ file }: { file: OtFileDTO }) {
  const h = file.header;
  const head: [string, string, string, string][] = [
    ["Patient Name:", file.patient.name, "UHID / IPD No.:", uhidIpd(file)],
    ["Age / Sex:", ageSex(file), "Date:", date(h.surgeryDate)],
    ["OT No.:", h.otNo, "Elective / Emergency:", h.caseType],
    ["Surgeon:", h.surgeon, "Anaesthetist:", h.anaesthetist],
    ["Planned Procedure:", h.procedure, "Site / Side:", h.siteSide],
  ];
  const label: CSSProperties = { ...cell, background: "#f3f3f3", width: "18%" };
  return (
    <div style={{ fontSize: 11 }}>
      <h1 style={{ textAlign: "center", fontSize: 20, fontWeight: 800, margin: "4px 0 12px" }}>OT PATIENT CHECKLIST</h1>
      <table style={table}><tbody>
        {head.map(([a, b, c, d]) => <tr key={a}><td style={label}>{a}</td><td style={{ ...cell, width: "36%" }}>{b}</td><td style={label}>{c}</td><td style={cell}>{d}</td></tr>)}
      </tbody></table>
      {CHECKLIST_SECTIONS.map((s) => {
        const v = (id: string) => str(file, "checklist", `${s.id}${id}`);
        return (
          <div key={s.id} style={{ marginTop: 12 }}>
            <h2 style={{ fontSize: 13, fontWeight: 800, margin: "0 0 4px", breakAfter: "avoid" }}>{s.number}. {s.title.toUpperCase()}</h2>
            <table style={table}>
              <thead><tr style={{ background: "#f3f3f3" }}><th style={{ ...cell, textAlign: "left", fontWeight: 400 }}>Checklist Item</th><th style={{ ...cell, width: 44, fontWeight: 400 }}>Done</th><th style={{ ...cell, width: "30%", textAlign: "left", fontWeight: 400 }}>Remarks</th></tr></thead>
              <tbody>
                {s.items.map((i) => {
                  const c = checkOf(file, i.id);
                  const entry = file.entries[fieldKey("checklist", i.id)];
                  const by = entry && !entry.auto ? `${entry.by}, ${stampShort(entry.at)}` : "";
                  return (
                    <tr key={i.id} style={{ breakInside: "avoid" }}>
                      <td style={cell}>{i.label}</td>
                      <td style={{ ...cell, textAlign: "center", fontSize: c.na ? 9 : 13 }}>{c.done ? "☑" : c.na ? "N/A" : "☐"}</td>
                      <td style={{ ...cell, fontSize: 9 }}>{c.remarks}{by && <span style={{ color: "#555" }}>{c.remarks ? " — " : ""}{by}</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {s.extra && (
              <table style={{ ...table, breakInside: "avoid" }}><tbody>
                <tr><td style={label}>{s.extra[0].label}:</td><td style={{ ...cell, width: "32%" }}>{v("By")}</td><td style={label}>{s.extra[1].label}:</td><td style={cell}>{v("Received")}</td></tr>
                <tr><td style={label}>Date/Time:</td><td style={cell}>{v("At")}</td><td style={label}>Vitals:</td><td style={cell}>BP {v("Bp") || "___"} | PR {v("Pr") || "___"} | RR {v("Rr") || "___"} | SpO₂ {v("Spo2") || "___"} | Temp {v("Temp") || "___"}</td></tr>
              </tbody></table>
            )}
          </div>
        );
      })}
      <div style={{ breakInside: "avoid" }}>
        <h2 style={{ fontSize: 13, fontWeight: 800, margin: "14px 0 4px" }}>FINAL SIGN-OFF</h2>
        <table style={table}><tbody>
          {OT_SIGNOFFS.filter((s) => s.sheet === "checklist").map((s) => (
            <tr key={s.id}><td style={{ ...label, height: 30 }}>{s.label}</td><td style={{ ...cell, width: "30%" }}>{file.signoffs[s.id]?.by}</td><td style={label}>Signature</td><td style={{ ...cell, fontSize: 9 }}><Signed file={file} id={s.id} /></td></tr>
          ))}
        </tbody></table>
        <p style={{ fontSize: 9, marginTop: 8 }}>{CHECKLIST_DOC} | Effective Date: __________ | Review Date: __________</p>
      </div>
    </div>
  );
}

// ── Pre-operative assessment ─────────────────────────────────────────────────

function Preop({ file }: { file: OtFileDTO }) {
  const v = (id: string) => str(file, "preop", id);
  const block = (label: string, value: string, height: number) => (
    <div style={{ marginTop: 14 }}><b>{label} :</b><div style={{ minHeight: height, whiteSpace: "pre-wrap", borderBottom: "1px solid #aaa", paddingTop: 3 }}>{value}</div></div>
  );
  const allergy = file.patient.allergyStatus === "No known allergies" ? "No known allergies" : file.patient.allergies || "Not recorded";
  return (
    <div style={{ border, padding: 18, fontSize: 12 }}>
      <h1 style={{ textAlign: "center", fontSize: 19, fontWeight: 800, textDecoration: "underline", margin: 0 }}>Pre Operative Assessment</h1>
      <p style={{ textAlign: "center", fontWeight: 700, margin: "8px 0 6px" }}>(To be filled by the operating Surgeon)</p>
      <Row><Line label="Date" value={date(v("date"))} /><Line label="Time" value={v("time")} /></Row>
      <Row><Line label="UHID No." value={file.patient.uhid} /><Line label="IPD No." value={file.patient.ipdNo} /></Row>
      <Row><Line label="Patient's Name" value={file.patient.name} grow={2} /><Line label="Age and Sex" value={ageSex(file)} /></Row>
      <Row><Line label="Known illnesses" value={file.patient.illnesses.join(", ")} grow={2} /><Line label="Allergies" value={allergy} /></Row>
      {block("Chief Complaints at Present", v("complaints"), 44)}
      {block("Examination", v("examination"), 56)}
      <Row mt={14}><b>Vitals :</b><Line label="BP" value={v("bp")} /><Line label="Pulse" value={v("pulse")} /><Line label="SPO2" value={v("spo2")} /><Line label="RR" value={v("rr")} /></Row>
      {block("Local Skin Condition", v("skin"), 22)}
      {block("Provisional Diagnosis", v("diagnosis"), 22)}
      {block("Treatment Plan", v("plan"), 34)}
      {block("Implant Details", v("implant"), 22)}
      <p style={{ marginTop: 14 }}><b>Type of Anaesthesia :</b><br /><Pick options={["SA", "GA", "Regional block", "LA"]} value={v("anaesthesia")} /></p>
      <Row><Line label="Patient to be shifted to OT at" value={v("shiftAt")} /></Row>
      <Row mt={26}><Line label="Signature" value={<Signed file={file} id="preop" />} /></Row>
      <Row><Line label="Surgeon's Name" value={file.signoffs.preop?.by ?? file.header.surgeon} /></Row>
    </div>
  );
}

// ── Anaesthesia record ───────────────────────────────────────────────────────

/** BP and heart rate on the paper's 40–200 grid. v = systolic, ^ = diastolic, dot = heart rate. */
function VitalsGraph({ columns }: { columns: OtChartColumn[] }) {
  const W = 360, H = 190, left = 28, top = 14, slots = Math.max(12, columns.length);
  const step = (W - left) / slots;
  const x = (i: number) => left + step * i + step / 2;
  const y = (n: number) => top + ((200 - Math.min(200, Math.max(40, n))) / 160) * (H - top - 4);
  const points = (key: "sbp" | "dbp" | "hr") => columns.map((c, i) => [x(i), Number(c[key])] as const).filter(([, n]) => Number.isFinite(n) && n > 0);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Blood pressure and heart rate over time">
      {[200, 180, 160, 140, 120, 100, 80, 60, 40].map((n) => (
        <g key={n}><line x1={left} x2={W} y1={y(n)} y2={y(n)} stroke="#ccc" strokeWidth="0.5" /><text x={left - 4} y={y(n) + 3} fontSize="8" textAnchor="end">{n}</text></g>
      ))}
      {Array.from({ length: slots + 1 }, (_, i) => <line key={i} x1={left + step * i} x2={left + step * i} y1={top} y2={H - 4} stroke="#ddd" strokeWidth="0.5" />)}
      {points("sbp").map(([px, n]) => <text key={`s${px}`} x={px} y={y(n) + 3} fontSize="10" textAnchor="middle">v</text>)}
      {points("dbp").map(([px, n]) => <text key={`d${px}`} x={px} y={y(n) + 5} fontSize="10" textAnchor="middle">^</text>)}
      <polyline fill="none" stroke="#000" strokeWidth="0.6" points={points("hr").map(([px, n]) => `${px},${y(n)}`).join(" ")} />
      {points("hr").map(([px, n]) => <circle key={`h${px}`} cx={px} cy={y(n)} r="1.8" />)}
      {columns.map((c, i) => c.event ? <text key={`e${i}`} x={x(i)} y={10} fontSize="12" textAnchor="middle">{c.event === "Incision" ? "ⓧ" : "Ⓢ"}</text> : null)}
    </svg>
  );
}

const bar: CSSProperties = { background: "#000", color: "#fff", fontWeight: 700, padding: "2px 6px", WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" };

function Anaesthesia({ file }: { file: OtFileDTO }) {
  const v = (id: string) => str(file, "anaesthesia", id);
  const m = (id: string) => list(file, "anaesthesia", id);
  const t = (id: string) => ticked(file, "anaesthesia", id);
  const chart = (valueOf(file, "anaesthesia:chart") as OtChartColumn[] | undefined) ?? [];
  const shown = Math.max(8, chart.length);
  const totals: Record<string, string> = { propofol: v("totalPropofol"), sux: v("totalSux"), atracurium: v("totalAtracurium"), reversal: v("totalReversal"), rl: v("totalRl"), dns: v("totalDns"), gas: v("totalGas"), vapour: v("vapourPct") };
  const rows = CHART_ROWS.filter((r) => r.id !== "event");
  const small: CSSProperties = { border, padding: "1px 2px", textAlign: "center", fontSize: chart.length > 12 ? 7 : 8, height: 13 };
  return (
    <div style={{ fontSize: 10, lineHeight: 1.45 }}>
      <h1 style={{ textAlign: "center", fontSize: 18, fontWeight: 800, textDecoration: "underline", margin: "0 0 6px" }}>ANESTHESIA RECORD</h1>
      <table style={table}><tbody>
        <tr><td style={{ ...cell, width: "52%" }}><b>Patients Name:</b> {file.patient.name}</td><td style={cell}><b>Age:</b> {file.patient.age}</td><td style={cell}><b>Sex:</b> {file.patient.sex}</td><td style={cell}><b>Date:</b> {date(v("date"))}</td></tr>
      </tbody></table>
      <table style={table}><tbody>
        <tr>
          <td style={{ ...cell, width: "28%" }}><b>PAC REVIEW :</b> <Pick options={["Yes", "No"]} value={v("pac")} /></td>
          <td style={{ ...cell, width: "30%" }}><b>Premedication :</b> {v("premed")}</td>
          <td style={cell}><b>Analgesic :</b> <Pick options={["Diclofenac", "Tramadol", "PCM"]} value={m("analgesic")} /><br /><b>Antibiotic :</b> {v("antibiotic")}</td>
        </tr>
      </tbody></table>
      <div style={{ display: "flex", border, borderTop: 0 }}>
        <div style={{ width: "34%", borderRight: border }}>
          <div style={{ padding: "2px 6px" }}><Tick on={t("machineCheck")}>Machine check : OK</Tick><Tick on={t("ventilatorCheck")}>Ventilator check : OK</Tick></div>
          <div style={bar}>GENERAL ANESTHESIA</div>
          <div style={{ padding: "2px 6px" }}>
            <Tick on={m("gaSteps").includes("Pre-oxygenation")}>Pre-oxygenation</Tick>
            <div><Pick options={["Face mask", "Airway"]} value={m("gaSteps")} /></div>
            <div><Pick options={["L.Scopy", "VL"]} value={m("gaSteps")} /></div>
            <div>ET Size : {v("etSize")} &nbsp; Cuff : <Pick options={["Yes", "No"]} value={v("cuff")} /></div>
            <div>Packing On : {v("packingOn")} &nbsp; Off : {v("packingOff")}</div>
            <div>Aid : {v("aid")}</div>
            <div>Cormack Lehane Gr. {v("cormack")}</div>
            <div>Difficulty Gr. {v("difficulty")}</div>
            {["Xylocaine spray", "Non-traumatic", "Air entry R-L equal", "Rapid sequence"].map((s) => <Tick key={s} on={m("gaSteps").includes(s)}>{s}</Tick>)}
            <div>Supraglottic Airway No. {v("sgaNo")} <Pick options={["RT"]} value={m("sga")} /></div>
            <div><Pick options={["LMA", "i-Gel"]} value={m("sga")} /></div>
            <div>Other {v("airwayOther")}</div>
            <div><Pick options={["DLT", "TT"]} value={m("sga")} /></div>
          </div>
          <div style={bar}>POSITION</div>
          <div style={{ padding: "2px 6px" }}>
            <Pick options={["Supine", "Prone", "Lateral", "Lithotomy", "Head low", "Head up"]} value={m("position")} />
            <Tick on={t("eyesTaped")}>Eyes taped shut</Tick><Tick on={t("padded")}>Pressure points padded</Tick>
          </div>
          <div style={bar}>MONITORING</div>
          <div style={{ padding: "2px 6px", display: "grid", gridTemplateColumns: "1fr 1fr" }}>
            {["ECG", "NIBP", "SpO₂", "RR", "ETCO₂", "Airway pressure", "Agent", "PNS", "Temp"].map((s) => <Tick key={s} on={m("monitoring").includes(s)}>{s}</Tick>)}
          </div>
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <table style={{ ...table, tableLayout: "fixed" }}>
            <thead><tr><th style={{ ...small, width: 92, textAlign: "left" }}>Time :</th>{Array.from({ length: shown }, (_, i) => <th key={i} style={small}>{chart[i]?.time}</th>)}<th style={{ ...small, width: 40 }}>Total</th></tr></thead>
            <tbody>
              {rows.slice(1).map((r) => (
                <tr key={r.id}>
                  <td style={{ ...small, textAlign: "left" }}>{r.id === "vapour" ? <>Vapour (%) <Pick options={["Iso", "Sevo", "Des", "Hal"]} value={v("vapour")} /></> : r.label}</td>
                  {Array.from({ length: shown }, (_, i) => <td key={i} style={small}>{chart[i]?.[r.id]}</td>)}
                  <td style={small}>{totals[r.id]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ padding: 4 }}>
            <div style={{ fontSize: 9 }}>ⓧ Incision &nbsp; Ⓢ Closure &nbsp; v systolic &nbsp; ^ diastolic &nbsp; • HR</div>
            <VitalsGraph columns={chart} />
          </div>
        </div>
      </div>
      <div style={{ display: "flex", border, borderTop: 0 }}>
        <div style={{ width: "34%", borderRight: border }}>
          <div style={bar}>SPONTANEOUS BREATHING</div>
          <div style={{ padding: "2px 6px" }}>
            <div><Pick options={["Spontaneous", "CMV", "Assist control", "PCV", "PS"]} value={m("ventMode")} /></div>
            <div>T.V. {v("tv")} ml &nbsp; Pr {v("pr")}</div>
            <div>Rate : {v("rate")} /Min. &nbsp; I : E {v("ie")}</div>
          </div>
        </div>
        <div style={{ flex: 1 }}>
          <div style={bar}>REGIONAL ANESTHESIA</div>
          <div style={{ padding: "2px 6px" }}>
            <div>Type : <Pick options={["SA", "EA", "Block", "LA"]} value={m("raType")} /> {v("block")} &nbsp; Size of Catheter Needle {v("needle")}</div>
            <div>Drug : <Pick options={["Bupivacaine", "Lignocaine", "Ropivacaine", "Adrenaline", "Opioids"]} value={m("raDrug")} /> {v("raDrugOther")}</div>
            <div>Concentration: {v("concentration")} &nbsp; Volume: {v("volume")} &nbsp; Site: {v("site")}</div>
            <div>Effect : <Pick options={["Satisfactory", "Unsatisfactory"]} value={v("effect")} /> &nbsp; Supplement : {v("supplement")}</div>
          </div>
        </div>
      </div>
      <div style={{ display: "flex", border, borderTop: 0, breakInside: "avoid" }}>
        <div style={{ width: "40%", borderRight: border }}>
          <div style={bar}>POSTOP SURGERY :</div>
          <div style={{ padding: "2px 6px" }}>
            <div>• Shifting to : <Pick options={["Ward", "HDU", "ICU"]} value={v("shiftTo")} /></div>
            <div>• Consciousness: Responds to {v("consciousness")} &nbsp; Pain- <Pick options={["Yes", "No"]} value={v("respondsPain")} /></div>
            <div>• Head Holding {v("headHolding")} &nbsp; • RS {v("rs")}</div>
            <div>• HR {v("hr")} &nbsp; • CVS {v("cvs")}</div>
            <div>• BP {v("bp")} &nbsp; • SpO₂ {v("spo2")}</div>
            <div>• Emesis : <Pick options={["Yes", "No"]} value={v("emesis")} /> &nbsp; • Rigors : <Pick options={["Yes", "No"]} value={v("rigors")} /></div>
          </div>
        </div>
        <div style={{ width: "34%", borderRight: border }}>
          <div style={bar}>POSTOP ORDERS :</div>
          <table style={table}><tbody>
            <tr><td style={cell}>NBM</td><td style={cell}>{v("nbm")} hrs</td></tr>
            <tr><td style={cell}>IV Fluid</td><td style={cell}>{v("ivFluid")}</td></tr>
            <tr><td style={cell}>O₂</td><td style={cell}>{v("o2Litre")} litre, for {v("o2Hours")} hrs</td></tr>
            <tr><td style={cell}>Position</td><td style={cell}><Pick options={["Head up", "Supine", "Head low"]} value={v("headPosition")} /></td></tr>
          </tbody></table>
        </div>
        <div style={{ flex: 1, padding: "2px 6px" }}>
          <b>INPUT</b><div>• IV : {v("inIv")}</div><div>• Irrigation : {v("inIrrigation")}</div>
          <b>OUTPUT</b><div>• UOP : {v("outUop")}</div><div>• MOP : {v("outMop")}</div><div>• Suction : {v("outSuction")}</div><div>• Blood Loss : {v("bloodLoss")}</div>
        </div>
      </div>
      <div style={{ border, borderTop: 0, padding: "4px 6px", display: "flex", justifyContent: "space-between", gap: 12 }}>
        <span><b>Name of Anaesthesiologist</b> {v("anaesthesiologist")}</span><span style={{ fontSize: 9 }}><Signed file={file} id="anaesthesia" /></span>
      </div>
    </div>
  );
}

// ── Operative notes ──────────────────────────────────────────────────────────

function OpNote({ file }: { file: OtFileDTO }) {
  const v = (id: string) => str(file, "opnote", id);
  const ruled: CSSProperties = {
    whiteSpace: "pre-wrap", lineHeight: "26px", minHeight: 390,
    backgroundImage: "repeating-linear-gradient(to bottom, transparent 0, transparent 25px, #000 25px, #000 26px)",
    WebkitPrintColorAdjust: "exact", printColorAdjust: "exact",
  };
  return (
    <div style={{ fontSize: 12 }}>
      <Row><Line label="PATIENT'S NAME" value={file.patient.name} /><Line label="UHID/IPD NO." value={uhidIpd(file)} /></Row>
      <Row><Line label="AGE" value={file.patient.age} /><Line label="SEX" value={file.patient.sex} /><Line label="ROOM NO." value={[file.patient.ward, file.patient.bed].filter(Boolean).join(" · ")} grow={2} /></Row>
      <Row><Line label="DATE OF ADMN." value={date(file.patient.admissionDate)} /></Row>
      <Row><Line label="DATE OF OPERATION" value={date(v("date"))} grow={2} /><Line label="START TIME" value={v("start")} /><Line label="END TIME" value={v("end")} /></Row>
      <Row><Line label="SURGERY" value={v("surgery")} /></Row>
      <Row><Line label="DR'S NAME" value={v("doctor")} /></Row>
      <p style={{ marginTop: 16, marginBottom: 4 }}><b>DETAILS :</b></p>
      <div style={ruled}>{v("details")}</div>
      <div style={{ display: "flex", borderTop: "2px solid #000", marginTop: 2, minHeight: 110, breakInside: "avoid" }}>
        <div style={{ width: "50%", borderRight: border, padding: 8, whiteSpace: "pre-wrap" }}><b style={{ textDecoration: "underline" }}>POST OPERATIVE CONDITION :</b><br />{v("condition")}</div>
        <div style={{ width: "50%", padding: 8, whiteSpace: "pre-wrap" }}><b style={{ textDecoration: "underline" }}>POST OPERATIVE ORDERS :</b><br />{v("orders")}</div>
      </div>
      <Row mt={24}><Line label="Signature" value={<Signed file={file} id="opnote" />} /></Row>
    </div>
  );
}

// ── Consents ─────────────────────────────────────────────────────────────────

export type ConsentLayout = "surgery" | "anaesthesia";
export interface ConsentPage { layout: ConsentLayout; doc: ConsentDocumentDTO }

function ConsentForm({ file, page }: { file: OtFileDTO; page: ConsentPage }) {
  const { doc, layout } = page;
  const lang = ((CONSENT_LANGUAGES as readonly string[]).includes(doc.language) ? doc.language : "English") as ConsentLanguage;
  const L = OT_CONSENT_LABELS[lang];
  const text = doc.texts[lang] ?? Object.values(doc.texts)[0];
  const english = doc.includeEnglish && lang !== "English" ? doc.texts.English : null;
  const self = !doc.signerRelation || doc.signerRelation === "Self";
  const signedOn = doc.signedAt ? stampShort(doc.signedAt) : "";
  const signature = doc.signatureData
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={doc.signatureData} alt="" style={{ maxHeight: 24, maxWidth: 160 }} />
    : doc.signedAt && doc.signedVia === "paper" ? "Signed on paper" : "";
  const female = file.patient.sex === "Female", male = file.patient.sex === "Male";
  const dateOfForm = new Date(doc.signedAt ?? doc.madeAt);
  const body = (t: { body: string }, tag: string) => <div lang={tag} style={{ whiteSpace: "pre-line", lineHeight: 1.45, marginTop: 8, textAlign: "justify" }}>{t.body}</div>;
  const witness = doc.witnessName ? <Row><Line label="Witness" value={doc.witnessName} /></Row> : null;

  if (layout === "surgery") {
    return (
      <div style={{ border, padding: 14, fontSize: 11 }}>
        <h1 lang={LANGUAGE_TAG[lang]} style={{ textAlign: "center", fontSize: 17, fontWeight: 800, margin: "0 0 8px" }}>{text.title}</h1>
        <div style={{ border, padding: "2px 10px 10px" }}>
          <Row mt={8}><Line label={L.patientName} value={file.patient.name} /></Row>
          <Row mt={8}>
            <Line label={L.age} value={file.patient.age} />
            <span style={{ whiteSpace: "nowrap" }}><b>{L.sex}</b> ({male ? " ✓ " : "   "}) {L.male} / ({female ? " ✓ " : "   "}) {L.female}</span>
            <Line label={L.uhid} value={file.patient.uhid} />
          </Row>
          <Row mt={8}><Line label={L.ipdNo} value={file.patient.ipdNo} /><Line label={L.date} value={dateOfForm.toLocaleDateString("en-GB")} /></Row>
          <Row mt={8}><Line label={L.address} value={file.patient.address} /></Row>
          <Row mt={8}><Line label={L.diagnosis} value={file.header.diagnosis} /></Row>
          <Row mt={8}><Line label={L.surgery} value={file.header.procedure} /></Row>
          <Row mt={8}><Line label={L.surgeon} value={file.header.surgeon} /><Line label={L.anaesthetist} value={file.header.anaesthetist} /></Row>
        </div>
        {body(text, LANGUAGE_TAG[lang])}
        {english && <div style={{ borderTop: "1px solid #999", marginTop: 12, paddingTop: 6 }}><b>{english.title}</b>{body(english, "en")}</div>}
        <div style={{ display: "flex", gap: 30, marginTop: 10, breakInside: "avoid" }}>
          <div style={{ flex: 1 }}>
            <Row mt={6}><Line label={L.relativeSign} value={self ? "" : signature} /></Row>
            <Row mt={6}><Line label={L.name} value={self ? "" : doc.signerName} /></Row>
            <Row mt={6}><Line label={L.age} /></Row>
            <Row mt={6}><Line label={L.relation} value={self ? "" : doc.signerRelation} /></Row>
            <Row mt={6}><Line label={L.address} value={self ? "" : file.patient.address} /></Row>
            <Row mt={6}><Line label={L.sign} value={self ? "" : signedOn} /></Row>
          </div>
          <div style={{ flex: 1 }}>
            <Row mt={6}><Line label={L.patientName} value={file.patient.name} /></Row>
            <Row mt={6}><Line label={L.address} value={file.patient.address} /></Row>
            <Row mt={6}><Line label={L.sex} value={male ? L.male : female ? L.female : file.patient.sex} /></Row>
            <Row mt={6}><Line label={L.date} value={doc.signedAt && self ? dateOfForm.toLocaleDateString("en-GB") : ""} /></Row>
            <Row mt={6}><Line label={L.day} value={doc.signedAt && self ? dateOfForm.toLocaleDateString(LANGUAGE_TAG[lang], { weekday: "long" }) : ""} /></Row>
            <Row mt={6}><Line label={L.time} value={doc.signedAt && self ? dateOfForm.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : ""} /></Row>
            <Row mt={6}><Line label={L.sign} value={self ? signature : ""} /></Row>
          </div>
        </div>
        {witness}
      </div>
    );
  }

  const person = (name: string, relation: string, mine: boolean) => (
    <div style={{ flex: 1, padding: "6px 8px" }}>
      <div style={{ display: "flex", justifyContent: "space-between" }}><b>{L.patientRelative}</b><span><b>{L.date}</b> {mine && doc.signedAt ? dateOfForm.toLocaleDateString("en-GB") : ""}</span></div>
      <Row mt={6}><Line label={L.name} value={name} /></Row>
      <Row mt={6}><Line label={L.ageSex} value={mine && self ? ageSex(file) : ""} /><Line label={L.mobile} value={mine && self ? file.patient.phone : ""} /></Row>
      <Row mt={6}><Line label={L.relationship} value={relation} /></Row>
      <Row mt={6}><Line label={L.address} value={mine && self ? file.patient.address : ""} /></Row>
      <Row mt={6}><Line label={L.sign} value={mine ? signature : ""} /></Row>
    </div>
  );
  return (
    <div style={{ fontSize: 11 }}>
      <div style={{ textAlign: "center" }}><h1 lang={LANGUAGE_TAG[lang]} style={{ display: "inline-block", border: "1.5px solid #000", borderRadius: 12, padding: "5px 18px", fontSize: 14, fontWeight: 800, margin: 0 }}>{text.title}</h1></div>
      <Row><Line label={L.patientName} value={file.patient.name} grow={2} /><Line label={L.uhid} value={file.patient.uhid} /><Line label={L.ipdNo} value={file.patient.ipdNo} /></Row>
      {body(text, LANGUAGE_TAG[lang])}
      {english && <div style={{ borderTop: "1px solid #999", marginTop: 12, paddingTop: 6 }}><b>{english.title}</b>{body(english, "en")}</div>}
      <div style={{ breakInside: "avoid" }}>
        <Row mt={20}><Line label={L.anaesthetistName} value={file.header.anaesthetist} /></Row>
        <Row><Line label={L.sign} /></Row>
        <div style={{ display: "flex", borderTop: border, marginTop: 14 }}>
          {person(self ? "" : doc.signerName ?? "", self ? "" : doc.signerRelation ?? "", !self)}
          <div style={{ borderLeft: border }} />
          {person(file.patient.name, "", self)}
        </div>
        {witness}
      </div>
    </div>
  );
}

// ── Printing ─────────────────────────────────────────────────────────────────

type Page = { sheet: "checklist" | "preop" | "anaesthesia" | "opnote" } | { sheet: "consent"; consent: ConsentPage };

/** The consent to print for a layout: a signed one if there is one, else the newest. */
function consentFor(file: OtFileDTO, role: ConsentLayout) {
  const mine = file.consents.filter((c) => c.roles.includes(role));
  return mine.find((c) => c.status === "Signed") ?? mine[0];
}

export function useOtPrinter(): {
  print: (file: OtFileDTO, sheets: OtSheetId[]) => Promise<void>;
  printConsent: (file: OtFileDTO, consentId: number, layout: ConsentLayout) => Promise<void>;
  node: ReactNode;
} {
  const hospital = useHospital();
  const ref = useRef<HTMLDivElement>(null);
  const [job, setJob] = useState<{ file: OtFileDTO; pages: Page[] } | null>(null);
  const [ready, setReady] = useState<{ file: OtFileDTO; pages: Page[] } | null>(null);

  const send = (file: OtFileDTO, pages: Page[]) => {
    if (pages.length === 0) return;
    // Browsers only open the print window right after a click. If fetching the consents took too long, ask for one more.
    if (navigator.userActivation && !navigator.userActivation.isActive) return setReady({ file, pages });
    setReady(null);
    // Render now (not on the next frame) so there is something in the DOM to print.
    flushSync(() => setJob({ file, pages }));
    printElement(ref.current?.firstElementChild as HTMLElement | null, `${file.fileNo} ${file.patient.name}`);
  };
  const load = async (id: number, layout: ConsentLayout): Promise<Page> => ({ sheet: "consent", consent: { layout, doc: await api.get<ConsentDocumentDTO>(`/consents/${id}/document`) } });

  const print = async (file: OtFileDTO, sheets: OtSheetId[]) => {
    const pages: Page[] = [];
    for (const s of sheets) {
      if (s === "consent-surgery" || s === "consent-anaesthesia") {
        const layout = s === "consent-surgery" ? "surgery" : "anaesthesia";
        const found = consentFor(file, layout);
        if (found) pages.push(await load(found.id, layout));
      } else pages.push({ sheet: s });
    }
    send(file, pages);
  };
  const printConsent = async (file: OtFileDTO, consentId: number, layout: ConsentLayout) => send(file, [await load(consentId, layout)]);

  const node = (
    <>
    {ready && (
      <div role="status" className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-[10px] border border-[color:var(--line)] bg-[color:var(--surface)] px-4 py-3 text-[13px] shadow-xl">
        <span>The pages are ready.</span>
        <button type="button" onClick={() => send(ready.file, ready.pages)} className={primaryBtn}>Print now</button>
        <button type="button" onClick={() => setReady(null)} className="cursor-pointer text-[color:var(--ink-soft)] hover:underline">Close</button>
      </div>
    )}
    <div ref={ref} aria-hidden style={{ position: "absolute", left: -99999, top: 0, width: 680 }}>
      {job && (
        <div style={{ fontFamily: FONT, color: "#000", background: "#fff", width: "100%", maxWidth: 680 }}>
          {job.pages.map((p, i) => (
            <div key={i} style={{ breakAfter: i < job.pages.length - 1 ? "page" : "auto" }}>
              <HospitalLine hospital={hospital} file={job.file} />
              {"consent" in p ? <ConsentForm file={job.file} page={p.consent} /> : p.sheet === "checklist" ? <Checklist file={job.file} /> : p.sheet === "preop" ? <Preop file={job.file} /> : p.sheet === "anaesthesia" ? <Anaesthesia file={job.file} /> : <OpNote file={job.file} />}
            </div>
          ))}
        </div>
      )}
    </div>
    </>
  );
  return { print, printConsent, node };
}
