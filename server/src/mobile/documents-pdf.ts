/** The patient app's printable pages: a bill receipt and the half prescription, built from the same patient-safe data the portal gets. */
import { hospitalsRepo } from "@/repositories";
import { type HospitalRow, type PatientRow } from "@/db/tables";
import { portalBill } from "@/services/portal-bills-service";
import { portalPrescription } from "@/services/portal-prescriptions-service";
import { handwrittenPdf } from "@/services/handwritten-rx-pdf";
import { makePdf, type PdfLine } from "@/mobile/pdf";

const money = (n: number) => `Rs. ${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const place = (h: HospitalRow | null) => [h?.address, h?.city, h?.state, h?.pincode].filter(Boolean).join(", ");

export async function receiptPdf(patient: PatientRow, billId: number): Promise<{ data: Buffer; fileName: string }> {
  const bill = await portalBill(billId, patient.id);
  const h = (await hospitalsRepo.getRow(patient.hospital_id)) as HospitalRow | null;
  const L: PdfLine[] = [
    { text: h?.name ?? "Hospital", size: 18, bold: true, align: "center" },
    { text: [place(h), h?.phone].filter(Boolean).join("  |  "), size: 9, align: "center", rule: true },
    { text: "RECEIPT", size: 13, bold: true, before: 10 },
    { text: `Bill no: ${bill.billNumber}      Date: ${bill.date}${bill.time ? ` ${bill.time}` : ""}`, before: 4 },
    { text: `Patient: ${patient.name}      UHID: ${patient.patient_code ?? ""}` },
    { text: `Type: ${bill.type}      Status: ${bill.status}${bill.paymentMode ? `      Paid by: ${bill.paymentMode}` : ""}${bill.paidOn ? `      Paid on: ${bill.paidOn}` : ""}`, rule: true },
    { text: "Items", bold: true, before: 8 },
  ];
  if (bill.items.length === 0) L.push({ text: bill.label || bill.type, indent: 8 });
  bill.items.forEach((i, n) => L.push({ text: `${n + 1}. ${i.name}   ${i.quantity} x ${money(i.rate)} = ${money(i.amount)}`, indent: 8 }));
  L.push({ text: "", rule: true });
  L.push({ text: `Subtotal: ${money(bill.amount)}`, align: "right", before: 6 });
  if (bill.discount) L.push({ text: `Discount: -${money(bill.discount)}`, align: "right" });
  if (bill.gst) L.push({ text: `GST: ${money(bill.gst)}`, align: "right" });
  L.push({ text: `Total: ${money(bill.total)}`, size: 12, bold: true, align: "right" });
  if (bill.status === "Pending" && bill.due != null) L.push({ text: `To pay: ${money(bill.due)}`, bold: true, align: "right" });
  L.push({ text: "This is a computer generated receipt.", size: 8, before: 24 });
  return { data: makePdf(L), fileName: `Receipt-${bill.billNumber}.pdf` };
}

/** The half prescription. The page uses the built-in fonts, so the directions are written in English whatever language the copy is in. */
export async function prescriptionPdf(patient: PatientRow, rxId: number): Promise<{ data: Buffer; fileName: string }> {
  const rx = await portalPrescription(rxId, patient.id, "English");
  if (rx.handwritten) return handwrittenPdf(patient.id, rxId);
  const lh = rx.letterhead as { enabled: boolean; name?: string; tagline?: string; useDoctorName?: boolean; leftLines?: string[]; footerLines?: string[] };
  const L: PdfLine[] = [];
  if (lh.enabled) {
    L.push({ text: (lh.name || rx.hospital.name).toUpperCase(), size: 18, bold: true, align: "center" });
    if (lh.tagline) L.push({ text: lh.tagline, size: 9, align: "center" });
    L.push({ text: lh.useDoctorName !== false ? rx.doctor.name : (lh.leftLines?.[0] ?? rx.doctor.name), size: 11, bold: true, before: 6 });
    for (const t of (lh.useDoctorName !== false ? lh.leftLines : lh.leftLines?.slice(1)) ?? []) L.push({ text: t, size: 9 });
  } else {
    L.push({ text: rx.hospital.name, size: 18, bold: true, align: "center" });
    L.push({ text: [rx.hospital.address, rx.hospital.phone].filter(Boolean).join("  |  "), size: 9, align: "center" });
    L.push({ text: `${rx.doctor.name}${rx.doctor.specialty ? `  -  ${rx.doctor.specialty}` : ""}`, size: 11, bold: true, before: 6 });
  }
  L.push({ text: "", rule: true });
  L.push({ text: `${rx.patient.name}, ${rx.patient.gender}, ${rx.patient.age} year(s)${rx.patient.phone ? `, ${rx.patient.phone}` : ""}`, before: 6 });
  L.push({ text: `UHID: ${rx.patient.uhid}      Rx: ${rx.rxNumber}      Date: ${rx.date}` });
  if (rx.allergies.length) L.push({ text: `ALLERGIES: ${rx.allergies.join(", ")}`, bold: true, before: 4 });
  if (rx.vitals) L.push({ text: `Vitals: ${rx.vitals}`, size: 9, before: 4 });
  if (rx.diagnosis.length) L.push({ text: `Diagnosis: ${rx.diagnosis.join("; ")}`, before: 6 });
  if (rx.remarks.length) L.push({ text: `Remarks: ${rx.remarks.join(" ")}` });
  L.push({ text: "PRESCRIPTION", size: 12, bold: true, align: "center", before: 12 });
  rx.items.forEach((i, n) => {
    L.push({ text: `${n + 1}. ${i.name}${i.generic ? ` (${i.generic})` : ""}${i.quantity ? `   Qty: ${i.quantity}` : ""}`, bold: true, before: 6 });
    L.push({ text: [i.pattern, i.timing, i.duration].filter(Boolean).join("   |   "), indent: 12, size: 9 });
    if (i.directions) L.push({ text: i.directions + (i.special ? ` ${i.special}` : ""), indent: 12, size: 9 });
  });
  if (rx.followUp) L.push({ text: `Follow-up: visit on ${rx.followUp}`, before: 12 });
  L.push({ text: "Not valid for Medico Legal Purpose.", size: 8, before: 24 });
  L.push({ text: "THIS IS A COMPUTER GENERATED PRESCRIPTION. SIGNATURE IS NOT REQUIRED.", size: 8 });
  if (lh.enabled && lh.footerLines?.length) {
    L.push({ text: "", rule: true, before: 8 });
    for (const f of lh.footerLines) L.push({ text: f, size: 9, align: "center" });
  }
  return { data: makePdf(L), fileName: `Prescription-${rx.rxNumber}.pdf` };
}
