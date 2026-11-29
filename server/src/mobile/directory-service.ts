/**
 * Patient mobile app: hospitals, doctors, and the doctors and hospitals the patient has connected to ("My doctors").
 * Hospitals are open to every patient (the register screen lists them before login); a patient's doctors come from their own hospital.
 */
import { departmentsRepo, doctorsRepo, hospitalsRepo } from "@/repositories";
import { type DepartmentRow, type DoctorRow, type HospitalRow, type PatientRow } from "@/db/tables";
import { NotFoundError } from "@/lib/errors";
import { hhmm, parseClock } from "@/lib/clock";
import { delRec, getRec, listRecs, putRec } from "@/mobile/store";

export const hospitalView = (h: HospitalRow) => ({
  id: String(h.id), name: h.name, code: h.code ?? "", address: h.address ?? "", city: h.city ?? "", state: h.state ?? "", pincode: h.pincode ?? "",
  phone: h.phone ?? "", mobile: h.mobile ?? "", email: h.email ?? "", website: h.website ?? "", workingHours: workingHoursOf(h.working_hours),
});

const SHORT: Record<string, string> = { Monday: "Mon", Tuesday: "Tue", Wednesday: "Wed", Thursday: "Thu", Friday: "Fri", Saturday: "Sat", Sunday: "Sun" };

/** The hospital's hours as "09:00-13:00" per part of the day, in the shape the app reads. */
function workingHoursOf(raw: unknown): { day: string; morning: string; evening: string; open: boolean }[] {
  if (!Array.isArray(raw)) return [];
  const range = (t: unknown) => {
    const parts = String(t ?? "").split(/[-–—]/).map((p) => parseClock(p.trim()));
    return parts.length === 2 && parts[0] != null && parts[1] != null ? `${hhmm(parts[0])}-${hhmm(parts[1])}` : "";
  };
  return (raw as { day?: string; open?: boolean; morning?: string; evening?: string }[]).map((d) => ({
    day: SHORT[String(d.day)] ?? String(d.day ?? "").slice(0, 3), morning: range(d.morning), evening: range(d.evening), open: d.open !== false,
  }));
}

export async function listHospitals() {
  const { rows } = await hospitalsRepo.listRows({ unpaged: true } as never);
  return (rows as HospitalRow[]).filter((h) => h.status === "Active").sort((a, b) => a.name.localeCompare(b.name)).map(hospitalView);
}

export async function getHospital(id: number) {
  const h = (await hospitalsRepo.getRow(id)) as HospitalRow | null;
  if (!h || h.status !== "Active") throw new NotFoundError("Hospital");
  return hospitalView(h);
}

async function doctorViews(rows: DoctorRow[], hospital: HospitalRow | null) {
  const { rows: depts } = await departmentsRepo.listRows({ unpaged: true, filters: [{ column: "hospital_id", op: "eq", value: hospital?.id ?? rows[0]?.hospital_id ?? 0 }] } as never);
  const dept = new Map((depts as DepartmentRow[]).map((d) => [d.id, d.name]));
  return rows.filter((d) => d.status !== "On Leave" || true).map((d) => ({
    id: String(d.id), name: d.name, specialty: d.specialty ?? "", departmentId: d.department_id != null ? String(d.department_id) : null,
    departmentName: (d.department_id != null ? dept.get(d.department_id) : undefined) ?? d.department ?? "", hospitalId: String(d.hospital_id),
    hospitalName: hospital?.name ?? "", qualification: "", experienceYears: (() => { const n = parseInt(String(d.experience ?? ""), 10); return Number.isFinite(n) ? n : null; })(), photoUrl: null as string | null,
  }));
}

export async function doctorsOfHospital(hospitalId: number) {
  const h = (await hospitalsRepo.getRow(hospitalId)) as HospitalRow | null;
  if (!h || h.status !== "Active") throw new NotFoundError("Hospital");
  const { rows } = await doctorsRepo.listRows({ unpaged: true, filters: [{ column: "hospital_id", op: "eq", value: hospitalId }] } as never);
  return doctorViews((rows as DoctorRow[]).sort((a, b) => a.name.localeCompare(b.name)), h);
}

export async function oneDoctor(patient: PatientRow, id: number) {
  const d = (await doctorsRepo.getRow(id)) as DoctorRow | null;
  if (!d || d.hospital_id !== patient.hospital_id) throw new NotFoundError("Doctor");
  const h = (await hospitalsRepo.getRow(d.hospital_id)) as HospitalRow | null;
  return (await doctorViews([d], h))[0];
}

// ── Connections ("My doctors", "My hospitals") ───────────────────────────────

export async function myDoctors(patient: PatientRow) {
  const ids = (await listRecs("sub-doctor", patient.id)).map((r) => Number(r.key));
  const out: DoctorRow[] = [];
  for (const id of ids) {
    const d = (await doctorsRepo.getRow(id)) as DoctorRow | null;
    if (d && d.hospital_id === patient.hospital_id) out.push(d);
  }
  const h = (await hospitalsRepo.getRow(patient.hospital_id)) as HospitalRow | null;
  return doctorViews(out, h);
}

export async function myHospitals(patient: PatientRow) {
  const ids = new Set<number>([patient.hospital_id, ...(await listRecs("sub-hospital", patient.id)).map((r) => Number(r.key))]);
  const out = [];
  for (const id of ids) {
    const h = (await hospitalsRepo.getRow(id)) as HospitalRow | null;
    if (h && h.status === "Active") out.push(hospitalView(h));
  }
  return out;
}

export async function connectDoctor(patient: PatientRow, id: number) {
  const d = (await doctorsRepo.getRow(id)) as DoctorRow | null;
  if (!d || d.hospital_id !== patient.hospital_id) throw new NotFoundError("Doctor");
  await putRec("sub-doctor", patient.id, String(id), { at: new Date().toISOString() }, patient.hospital_id);
}

export async function disconnectDoctor(patient: PatientRow, id: number) {
  const r = await getRec("sub-doctor", patient.id, String(id));
  if (r) await delRec(r.id);
}

export async function connectHospital(patient: PatientRow, id: number) {
  const h = (await hospitalsRepo.getRow(id)) as HospitalRow | null;
  if (!h || h.status !== "Active") throw new NotFoundError("Hospital");
  await putRec("sub-hospital", patient.id, String(id), { at: new Date().toISOString() }, patient.hospital_id);
}

export async function disconnectHospital(patient: PatientRow, id: number) {
  const r = await getRec("sub-hospital", patient.id, String(id));
  if (r) await delRec(r.id);
}
