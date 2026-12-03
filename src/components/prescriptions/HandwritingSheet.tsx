"use client";

/**
 * The page a doctor writes on with a pen: an A4 sheet with the hospital's letterhead (or plain, for pre-printed paper) and the
 * patient's line. It is always laid out at one fixed size and only scaled to fit, so ink lands on the same spot on any screen,
 * on paper and in the PDF. Colours are plain hex because the PDF is made from a picture of the sheet.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { hospitalAddress, type HospitalSettings } from "@/components/shared/DocumentLetterhead";
import { LetterheadFooter, LetterheadHeader, LetterheadWatermark, parseDesign } from "@/components/shared/LetterheadDesign";

export const SHEET_W = 860;
export const SHEET_H = 1216;
export type Paper = "letterhead" | "plain";

export interface SheetInfo {
  patientName: string;
  patientAge: number | string;
  gender?: string | null;
  uhid?: string | null;
  allergies?: string | null;
  doctorName: string;
  doctorLine?: string | null;
  dateText: string;
  rxNumber?: string;
}

export function HandwritingSheet({ hospital, info, paper, page, pages, children }: {
  hospital: HospitalSettings;
  info: SheetInfo;
  paper: Paper;
  page: number;
  pages: number;
  /** The ink, laid over the whole sheet. */
  children?: ReactNode;
}) {
  const head = paper === "letterhead";
  const design = parseDesign(hospital.letterheadDesign);
  const dz = head && design.enabled ? design : null;
  const photo = head && !dz && hospital.letterheadUrl ? hospital.letterheadUrl : null;
  const standard = head && !dz && !photo;
  const brand = "#009598";
  const address = hospitalAddress(hospital);

  const patientLine = (
    <div style={{ padding: "6px 36px 8px", borderBottom: "1px solid #d5d9e0", fontSize: 13 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 16 }}>
        <span><b>{info.patientName}</b>{info.gender ? `, ${info.gender}` : ""}, {info.patientAge} year(s){info.uhid ? ` · UHID ${info.uhid}` : ""}</span>
        <b>{info.dateText}</b>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 16, marginTop: 2, fontSize: 12 }}>
        <span style={{ color: "#b3001b" }}>{info.allergies ? `Allergies: ${info.allergies}` : ""}</span>
        <span>{info.doctorName}{info.doctorLine ? ` · ${info.doctorLine}` : ""}</span>
      </div>
    </div>
  );

  return (
    <div style={{ width: SHEET_W, height: SHEET_H, position: "relative", overflow: "hidden", background: "#ffffff", color: "#11111c", fontFamily: "Arial, Helvetica, sans-serif", display: "flex", flexDirection: "column", textAlign: "left" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {photo && <img src={photo} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "fill" }} />}
      {dz && <LetterheadWatermark design={dz} />}
      {dz && <LetterheadHeader design={dz} doctorName={info.doctorName} doctorLine={info.doctorLine ?? undefined} />}
      {standard && (
        <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "20px 36px 12px", borderBottom: `2px solid ${brand}` }}>
          {hospital.logoUrl && /* eslint-disable-next-line @next/next/no-img-element */ <img src={hospital.logoUrl} alt="" style={{ width: 56, height: 56, objectFit: "contain" }} />}
          <div>
            <div style={{ fontSize: 24, fontWeight: 700, color: brand }}>{hospital.name || "Hospital"}</div>
            <div style={{ fontSize: 12, color: "#333333" }}>{[address, hospital.phone && `Contact: ${hospital.phone}`, hospital.email].filter(Boolean).join("  |  ")}</div>
          </div>
        </div>
      )}
      {/* On pre-printed or photographed letterhead the patient's line starts below its printed header. */}
      <div style={{ position: "relative", marginTop: photo || !head ? Math.round(((hospital.letterheadTopMm ?? 45) / 297) * SHEET_H) : 0 }}>{patientLine}</div>
      <div style={{ position: "relative", padding: "10px 36px", fontSize: 26, fontWeight: 700, color: dz ? dz.accent : brand }}>℞</div>
      <div style={{ flex: 1 }} />
      <div style={{ position: "relative", display: "flex", justifyContent: "space-between", padding: "4px 36px 8px", fontSize: 11, marginBottom: photo || !head ? Math.round(((hospital.letterheadBottomMm ?? 25) / 297) * SHEET_H) : 0 }}>
        <span>{info.rxNumber ?? ""}{pages > 1 ? `${info.rxNumber ? " · " : ""}Page ${page} of ${pages}` : ""}</span>
        <b>{info.doctorName}</b>
      </div>
      {dz && <LetterheadFooter design={dz} />}
      {standard && <div style={{ background: brand, color: "#ffffff", textAlign: "center", padding: "7px 28px", fontSize: 11 }}><b>{hospital.name}</b>{address ? ` · ${address}` : ""}</div>}
      <div style={{ position: "absolute", inset: 0 }}>{children}</div>
    </div>
  );
}

/** Shrinks (or grows) a fixed-size sheet to the width available. */
export function ScaledSheet({ children, maxWidth = 980 }: { children: ReactNode; maxWidth?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => setScale(el.clientWidth / SHEET_W);
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return (
    <div ref={box} style={{ width: "100%", maxWidth, margin: "0 auto", height: SHEET_H * scale, overflow: "hidden", boxShadow: "0 0 0 1px #d5d9e0" }}>
      <div style={{ width: SHEET_W, height: SHEET_H, transform: `scale(${scale})`, transformOrigin: "top left" }}>{children}</div>
    </div>
  );
}
