/** The patient's PDF of a handwritten prescription (patient app and portal). Only their own, and never a draft. */
import { hospitalsRepo, prescriptionsRepo } from "@/repositories";
import { type HospitalRow, type PrescriptionRow } from "@/db/tables";
import { NotFoundError } from "@/lib/errors";
import { assertPatientRecord, dayOf, portalPatient } from "@/services/portal-common";
import { inkRowsOf } from "@/services/handwritten-rx-service";
import { makeInkPdf, type InkText } from "@/mobile/ink-pdf";

export async function handwrittenPdf(patientId: number, rxId: number): Promise<{ data: Buffer; fileName: string }> {
  const patient = await portalPatient(patientId);
  const rx = assertPatientRecord((await prescriptionsRepo.getRow(rxId)) as PrescriptionRow | null, patient, "Prescription");
  if (rx.status === "Draft" || !rx.handwritten) throw new NotFoundError("Prescription");
  const ink = (await inkRowsOf(rx.id))[0];
  if (!ink || ink.hospital_id !== rx.hospital_id) throw new NotFoundError("Prescription");
  const h = (await hospitalsRepo.getRow(rx.hospital_id)) as HospitalRow | null;

  // Where the patient's line starts: under the typed header, or under the printed header the pad left room for.
  const preprinted = ink.paper === "plain" || (Boolean(h?.letterhead_url) && !h?.letterhead_design?.includes('"enabled":true'));
  const line = preprinted ? Math.round(((h?.letterhead_top_mm ?? 45) / 297) * 842) + 14 : 80;

  const pages = ink.pages.map((picture, n) => {
    const texts: InkText[] = [
      { text: h?.name ?? "Hospital", x: 25, top: 34, size: 17, bold: true },
      { text: [h?.address, h?.city, h?.state, h?.pincode, h?.phone].filter(Boolean).join(", "), x: 25, top: 52, size: 8 },
      { text: `${patient.name}, ${patient.gender ?? ""}, ${rx.patient_age} year(s)${patient.patient_code ? `   UHID ${patient.patient_code}` : ""}`, x: 25, top: line, bold: true },
      { text: dayOf(rx.created_at), x: 505, top: line },
      { text: patient.allergies ? `Allergies: ${patient.allergies}`.slice(0, 70) : "", x: 25, top: line + 14, size: 9 },
      { text: rx.doctor, x: 420, top: line + 14, size: 9 },
      { text: `${rx.rx_number}${ink.pages.length > 1 ? `   Page ${n + 1} of ${ink.pages.length}` : ""}`, x: 25, top: 820, size: 8 },
      { text: rx.doctor, x: 420, top: 820, size: 9, bold: true },
    ];
    return { ink: picture, texts, rules: [line + 22] };
  });
  return { data: makeInkPdf(pages), fileName: `Prescription-${rx.rx_number}.pdf` };
}
