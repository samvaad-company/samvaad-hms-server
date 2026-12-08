/**
 * The text of lab and radiology reports.
 *
 * The uploaded file is never changed or removed: its text is read into `report_texts` beside it, as a draft. A report handler (the
 * same roles that may upload) compares it with the original, corrects it and marks it checked. Only checked text is shown to anyone
 * else or turned into a PDF; until then everybody gets the original, as before. A new upload leaves the old text behind (it belongs
 * to a different file) and starts again from a draft.
 *
 * Who can reach a report's text is decided exactly as for the report itself.
 */
import { createHash } from "node:crypto";
import { hospitalsRepo, labCentersRepo, labRepo, patientsRepo, radiologyCentersRepo, radiologyRepo, reportTextsRepo } from "@/repositories";
import { type HospitalRow, type LabTestRow, type RadiologyTestRow, type ReportTextRow } from "@/db/tables";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { type Session } from "@/auth/session";
import { audit } from "@/services/audit";
import { assertLabAccessible } from "@/services/lab-service";
import { assertRadiologyAccessible } from "@/services/radiology-service";
import { mimeOfName, readReportBytes } from "@/services/report-files";
import { MAX_TEXT_CHARS, readReport, type ReadResult } from "@/services/report-text-reader";
import { appendOriginal, makeReportPdf, unprintableChars } from "@/services/report-pdf";
import { displayDate, displayTime } from "@/services/helpers";
import { canUploadReports } from "@shared/lib/report-upload-roles";
import { type ReportKind } from "@shared/lib/report-path";
import type { ReportTextDTO } from "@shared/types/api";

type TestRow = LabTestRow | RadiologyTestRow;

async function loadTest(kind: ReportKind, id: number, actor: Session): Promise<TestRow> {
  if (kind === "lab") {
    const row = await labRepo.getRow(id);
    assertLabAccessible(row, actor, "Lab test");
    return row;
  }
  const row = await radiologyRepo.getRow(id);
  assertRadiologyAccessible(row, actor, "Radiology test");
  return row;
}

const sourceKey = (test: TestRow): string => createHash("sha256").update(test.report_file ?? "").digest("hex");

async function storedText(kind: ReportKind, testId: number): Promise<ReportTextRow | null> {
  return (await reportTextsRepo.findRow([{ column: "kind", op: "eq", value: kind }, { column: "test_id", op: "eq", value: testId }])) as ReportTextRow | null;
}

/** The text that belongs to the file now on the test (text read from a replaced file is ignored). */
async function currentText(kind: ReportKind, test: TestRow): Promise<ReportTextRow | null> {
  if (!test.report_file) return null;
  const row = await storedText(kind, test.id);
  return row && row.source_key === sourceKey(test) ? row : null;
}

/** Checked text that can be printed faithfully, or null. */
async function printableText(kind: ReportKind, test: TestRow): Promise<ReportTextRow | null> {
  const row = await currentText(kind, test);
  return row && row.status === "checked" && !unprintableChars(row.text) ? row : null;
}

function dto(row: ReportTextRow | null, actor: Session): ReportTextDTO {
  const canEdit = canUploadReports(actor.role);
  const checked = row?.status === "checked";
  const state = !row ? "none" : checked ? "checked" : "draft";
  // A draft is not yet something to rely on, so only the people who check it see its words.
  const shown = row && (checked || canEdit) ? row : null;
  const unprintable = shown ? unprintableChars(shown.text) : "";
  return {
    state,
    text: shown?.text ?? "",
    method: shown?.method ?? null,
    note: canEdit ? row?.read_note ?? "" : "",
    checkedBy: checked ? row!.checked_by : null,
    checkedAt: checked ? row!.checked_at : null,
    version: row?.version ?? 0,
    canEdit,
    unprintable,
    pdfReady: checked && !unprintable,
  };
}

export async function getReportText(kind: ReportKind, id: number, actor: Session): Promise<ReportTextDTO> {
  const test = await loadTest(kind, id, actor);
  if (!test.report_file) throw new NotFoundError("Report document");
  return dto(await currentText(kind, test), actor);
}

async function put(kind: ReportKind, test: TestRow, patch: Record<string, unknown>): Promise<ReportTextRow> {
  const row = await storedText(kind, test.id);
  const values = { hospital_id: test.hospital_id, kind, test_id: test.id, source_key: sourceKey(test), version: (row?.version ?? 0) + 1, ...patch };
  return (row ? await reportTextsRepo.update(row.id, values) : await reportTextsRepo.create(values)) as ReportTextRow;
}

/** Reads the attached file into a draft. Run after every upload, and again when asked. */
export async function readReportText(kind: ReportKind, id: number, actor: Session): Promise<ReportTextDTO> {
  if (!canUploadReports(actor.role)) throw new ForbiddenError("Only lab/radiology report handlers can read a report into text");
  const test = await loadTest(kind, id, actor);
  if (!test.report_file) throw new NotFoundError("Report document");
  const fileName = test.report_file_name ?? "report";

  let result: ReadResult;
  try {
    const file = await readReportBytes(test.report_file, fileName);
    // Judge a picture by its name when storage calls it something vague.
    const type = file.mimeType === "application/octet-stream" ? mimeOfName(fileName) : file.mimeType;
    result = await readReport(file.data, type, { hospitalId: test.hospital_id, userId: actor.userId, userName: actor.name, ref: `${kind}-${test.id}` });
  } catch (err) {
    logger.warn("report.text.read.failed", { kind, id, error: err instanceof Error ? err.message : String(err) });
    result = { text: "", method: null, note: "The file could not be fetched just now. Try reading it again." };
  }

  const before = await currentText(kind, test);
  // A failed re-read must not wipe text that is already there.
  if (before && before.text && !result.text) return dto({ ...before, read_note: result.note }, actor);

  const row = await put(kind, test, { text: result.text, method: result.method, status: "draft", read_note: result.note, updated_by: actor.name, checked_by: null, checked_at: null });
  await audit(actor, "read-report-text", kind, id, { method: result.method, characters: result.text.length });
  return dto(row, actor);
}

/** Save corrections, and with `checked: true` vouch for the text. Saving without it takes a checked report back to draft. */
export async function saveReportText(kind: ReportKind, id: number, input: unknown, actor: Session): Promise<ReportTextDTO> {
  if (!canUploadReports(actor.role)) throw new ForbiddenError("Only lab/radiology report handlers can edit a report's text");
  const test = await loadTest(kind, id, actor);
  if (!test.report_file) throw new NotFoundError("Report document");

  const body = (input ?? {}) as { text?: unknown; checked?: unknown; version?: unknown };
  if (typeof body.text !== "string") throw new BadRequestError("text is required");
  if (body.text.length > MAX_TEXT_CHARS) throw new BadRequestError(`The text is too long (${MAX_TEXT_CHARS.toLocaleString("en-IN")} characters at most)`);
  const text = body.text.replace(/\r\n?/g, "\n").replace(/\s+$/, "");
  const checked = body.checked === true;
  if (checked && !text.trim()) throw new BadRequestError("There is no text to mark as checked");

  const before = await currentText(kind, test);
  if (Number(body.version) !== (before?.version ?? 0)) throw new ConflictError("The report or its text changed while you were working. Open it again before saving.");

  const row = await put(kind, test, {
    text,
    method: before && before.text === text ? before.method : before?.method ?? "typed",
    status: checked ? "checked" : "draft",
    read_note: before?.read_note ?? "",
    updated_by: actor.name,
    checked_by: checked ? actor.name : null,
    checked_at: checked ? `${displayDate()}, ${displayTime()}` : null,
  });
  await audit(actor, checked ? "check-report-text" : "edit-report-text", kind, id, { version: row.version });
  return dto(row, actor);
}

// ── PDF ──────────────────────────────────────────────────────────────────────

async function pdfOf(kind: ReportKind, test: TestRow, row: ReportTextRow): Promise<Buffer> {
  const centerId = kind === "lab" ? (test as LabTestRow).lab_center_id : (test as RadiologyTestRow).radiology_center_id;
  const [hospital, patient, center] = await Promise.all([
    hospitalsRepo.getRow(test.hospital_id) as Promise<HospitalRow | null>,
    test.patient_id != null ? patientsRepo.getRow(test.patient_id) : null,
    centerId != null ? (kind === "lab" ? labCentersRepo.getRow(centerId) : radiologyCentersRepo.getRow(centerId)) : null,
  ]);
  const own = patient && patient.hospital_id === test.hospital_id ? patient : null;
  return makeReportPdf({
    hospital: {
      name: hospital?.name ?? "Hospital",
      lines: [
        [hospital?.address, hospital?.city, hospital?.state, hospital?.pincode].filter(Boolean).join(", "),
        [hospital?.phone && `Phone ${hospital.phone}`, hospital?.email, hospital?.reg_number && `Reg. no. ${hospital.reg_number}`].filter(Boolean).join("  |  "),
      ],
    },
    title: `${kind === "lab" ? "Laboratory" : "Radiology"} report: ${test.test_name}`,
    details: [
      ["Patient", test.patient_name],
      ["Patient ID", own?.patient_code ?? ""],
      ["Age / sex", [`${own?.age ?? test.patient_age} yrs`, own?.gender].filter(Boolean).join(" / ")],
      ["Order no.", test.order_number ?? ""],
      ["Ordered on", test.test_date ?? ""],
      ["Referred by", test.doctor ?? ""],
      ["Reported at", center?.name ?? ""],
      ["Report uploaded", [test.report_uploaded_at, test.report_uploaded_by && `by ${test.report_uploaded_by}`].filter(Boolean).join(" ")],
    ],
    text: row.text,
    remarks: test.report_note ?? "",
    checked: `Text checked against the original by ${row.checked_by} on ${row.checked_at}.`,
    footer: "This is a typed copy of the uploaded report. The original, with its signatures and images, remains the report of record.",
  });
}

const baseName = (name: string) => name.replace(/\.[^.]*$/, "") || "report";

export interface ReportDownload { data: Buffer; mimeType: string; fileName: string }

/** Staff: the PDF made from the checked text, or the original file. */
export async function reportDownload(kind: ReportKind, id: number, as: "text" | "original", actor: Session): Promise<ReportDownload> {
  const test = await loadTest(kind, id, actor);
  if (!test.report_file) throw new NotFoundError("Report document");
  const fileName = test.report_file_name ?? "report";
  let out: ReportDownload;
  if (as === "original") {
    const file = await readReportBytes(test.report_file, fileName);
    out = { ...file, fileName };
  } else {
    const row = await printableText(kind, test);
    if (!row) throw new ConflictError("This report has no checked text to print yet. Use the original.");
    out = { data: await pdfOf(kind, test, row), mimeType: "application/pdf", fileName: `${baseName(fileName)}.pdf` };
  }
  await audit(actor, "download-report", kind, id, { as });
  return out;
}

/**
 * The one file a patient gets: the typed copy followed by the original's pages, once the text is checked. Null means "give them
 * the original" (not checked yet, or the two can't be joined).
 */
export async function patientReportPdf(kind: ReportKind, test: TestRow, original: { data: Buffer; mimeType: string }): Promise<{ data: Buffer; fileName: string } | null> {
  try {
    const row = await printableText(kind, test);
    if (!row) return null;
    const data = await appendOriginal(await pdfOf(kind, test, row), original);
    return data ? { data, fileName: `${baseName(test.report_file_name || test.test_name)}.pdf` } : null;
  } catch (err) {
    logger.warn("report.text.patient.failed", { kind, id: test.id, error: err instanceof Error ? err.message : String(err) });
    return null;
  }
}

/** Which of these tests a patient would get as a joined PDF, so the list can say so before the download. */
export async function testsWithPatientPdf(kind: ReportKind, tests: TestRow[]): Promise<Set<number>> {
  const out = new Set<number>();
  for (const t of tests) {
    if (!/\.(pdf|png|jpe?g)$/i.test(t.report_file_name ?? "")) continue;
    if (await printableText(kind, t)) out.add(t.id);
  }
  return out;
}
