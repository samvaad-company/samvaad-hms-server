/** The app's older "Reports" screens, answered from the same records the newer ones use (lab, radiology, documents). */
import { portalRecords, type RecordRow } from "@/services/portal-records-service";
import { prettyDate } from "@/mobile/medicines-service";

const SOURCE: Record<string, string> = { lab: "lab_tests", radiology: "radiology_tests", document: "documents" };
const TYPE = (mime?: string) => (mime === "application/pdf" ? "pdf" : mime?.startsWith("image/") ? "image" : "");

export const reportOf = (r: RecordRow) => ({
  id: r.id, name: r.title, category: r.category ?? (r.kind === "lab" ? "Lab" : r.kind === "radiology" ? "Radiology" : "Document"), date: prettyDate(r.date),
  doctorName: r.doctorName ?? null, status: r.status ?? (r.reviewStatus === "pending" ? "Under review" : r.reviewStatus === "rejected" ? "Not accepted" : "Available"),
  fileType: TYPE(r.mimeType), hasFile: r.hasFile, source: r.source === "patient" ? "uploads" : SOURCE[r.kind],
});

export async function allReports(patientId: number, onlyMine: boolean) {
  const rows = await portalRecords(patientId, "all", 1, 50);
  return rows.filter((r) => !onlyMine || r.source === "patient").map(reportOf);
}
