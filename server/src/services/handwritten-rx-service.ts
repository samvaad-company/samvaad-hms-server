/**
 * Handwritten prescriptions: the doctor writes with a pen on a tablet and the page is saved as written.
 *
 * Each page is a transparent PNG of the ink only; the letterhead and patient details are drawn under it when shown or printed.
 * The ink lives in its own collection so prescription lists stay small. It is written once and never edited: a correction is a new
 * prescription. Nothing reads the handwriting, so it carries no medicine lines (no stock matching, ward orders or patient reminders).
 */
import { doctorsRepo, patientsRepo, prescriptionInkRepo, prescriptionsRepo } from "@/repositories";
import { type PrescriptionRow } from "@/db/tables";
import { BadRequestError } from "@/lib/errors";
import { validate } from "@/lib/validation";
import { enforceRate } from "@/lib/rate-limit";
import { displayDate } from "@/services/helpers";
import { scopeToHospital, assertOwnedByHospital } from "@/services/hospital-scope";
import { toPrescriptionDTO } from "@/repositories/mappers";
import { audit } from "@/services/audit";
import { type Session } from "@/auth/session";

export const MAX_INK_PAGES = 4;
const MAX_PAGE_CHARS = 700_000;
export const MAX_INK_BODY = MAX_INK_PAGES * MAX_PAGE_CHARS + 20_000;

const PREFIX = "data:image/png;base64,";

/** Only a real PNG of a sensible size is kept: it is later shown inside the app, so nothing else may pass as a page. */
function checkPage(page: unknown): string {
  if (typeof page !== "string" || !page.startsWith(PREFIX)) throw new BadRequestError("Each page must be a PNG picture");
  if (page.length > MAX_PAGE_CHARS) throw new BadRequestError("A page is too large to save");
  const data = page.slice(PREFIX.length);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new BadRequestError("Each page must be a PNG picture");
  const head = Buffer.from(data.slice(0, 32), "base64");
  const isPng = head.length >= 24 && head.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) && head.toString("latin1", 12, 16) === "IHDR";
  if (!isPng) throw new BadRequestError("Each page must be a PNG picture");
  const width = head.readUInt32BE(16), height = head.readUInt32BE(20);
  if (width < 1 || height < 1 || width > 1800 || height > 2500) throw new BadRequestError("A page picture has the wrong size");
  return page;
}

const schema = {
  patientId: { type: "number", required: true },
  doctorId: { type: "number", required: true },
  diagnosis: { type: "string", required: false, max: 240, default: "" },
  paper: { type: "enum", required: false, values: ["letterhead", "plain"], default: "letterhead" },
} as const;

export async function createHandwrittenPrescription(input: unknown, actor: Session) {
  await enforceRate(`rx-ink:${actor.userId}`, 20, 60_000);
  const data = validate(schema, input);
  const raw = (input as { pages?: unknown }).pages;
  if (!Array.isArray(raw) || raw.length < 1) throw new BadRequestError("Write the prescription before saving");
  if (raw.length > MAX_INK_PAGES) throw new BadRequestError(`A prescription can have at most ${MAX_INK_PAGES} pages`);
  const pages = raw.map(checkPage);

  // A doctor signs only their own handwriting, whatever the request says.
  const doctorId = actor.role === "Doctor" && actor.doctorId != null ? actor.doctorId : data.doctorId;
  const patient = await patientsRepo.getRow(data.patientId);
  assertOwnedByHospital(patient, actor, "Patient");
  const doctor = await doctorsRepo.getRow(doctorId);
  assertOwnedByHospital(doctor, actor, "Doctor");

  const all = await prescriptionsRepo.listRows(scopeToHospital({ unpaged: true }, actor));
  const rxNumber = `RX-${displayDate().replace(/\s/g, "")}-${String(all.rows.length + 1).padStart(3, "0")}`;
  const header = (await prescriptionsRepo.create({
    hospital_id: actor.hospitalId,
    rx_number: rxNumber,
    patient_id: patient.id,
    patient_name: patient.name,
    patient_age: patient.age,
    doctor_id: doctor.id,
    doctor: doctor.name,
    diagnosis: data.diagnosis?.trim() || "Handwritten prescription",
    medicine_count: 0,
    prescribed_date: displayDate(),
    status: "Pending",
    consultation: null,
    language: "English",
    handwritten: true,
  })) as PrescriptionRow;

  try {
    await prescriptionInkRepo.create({ hospital_id: actor.hospitalId, prescription_id: header.id, paper: data.paper ?? "letterhead", pages });
  } catch (error) {
    await prescriptionsRepo.remove(header.id).catch(() => null); // never leave a prescription with nothing written on it
    throw error;
  }
  await audit(actor, "create", "prescription", header.id, { rxNumber, handwritten: true, pages: pages.length });
  return toPrescriptionDTO(header, []);
}

export async function inkRowsOf(prescriptionId: number) {
  const { rows } = await prescriptionInkRepo.listRows({ unpaged: true, filters: [{ column: "prescription_id", op: "eq", value: prescriptionId }] });
  return rows;
}
