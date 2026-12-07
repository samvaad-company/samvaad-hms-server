"use client";

/** The list of OT files and the box that opens one for an inpatient. Used by the OT sheets section and the inpatient chart. */
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api/client";
import { useItem, useMutation } from "@/lib/api/hooks";
import { Modal } from "@/components/shared/Modal";
import { FormInput, FormRow, FormSelect } from "@/components/shared/FormRow";
import { SearchSelect } from "@/components/shared/SearchSelect";
import { DialogButtons, Empty, ErrorNote, Pill, attempt, dmy, todayLocal } from "@/components/mrd/shared";
import { OT_CASE_TYPES, OT_SHEETS, OT_SHEET_TITLE, type OtFileDTO, type OtFileOptionsDTO, type OtFileSummaryDTO, type OtSheetId } from "@/types/ot-sheets";

const SHORT: Record<OtSheetId, string> = { checklist: "Checklist", preop: "Pre-op", "consent-surgery": "OT consent", "consent-anaesthesia": "Anaes. consent", anaesthesia: "Anaes. record", opnote: "Op notes" };

export function SheetChips({ completed }: { completed: OtSheetId[] }) {
  return (
    <span className="flex flex-wrap gap-1">
      {OT_SHEETS.map((s) => {
        const done = completed.includes(s);
        return <span key={s} title={`${OT_SHEET_TITLE[s]}: ${done ? "signed" : "not signed yet"}`}><Pill tone={done ? "green" : "grey"}>{done ? "✓ " : ""}{SHORT[s]}</Pill></span>;
      })}
    </span>
  );
}

export function OtFileTable({ files, loading, empty, showPatient = true }: { files: OtFileSummaryDTO[]; loading: boolean; empty: string; showPatient?: boolean }) {
  if (loading) return <Empty>Loading…</Empty>;
  if (files.length === 0) return <Empty>{empty}</Empty>;
  return (
    <ul className="divide-y divide-[color:var(--line)]">
      {files.map((f) => (
        <li key={f.id}>
          <Link href={`/ot-checklists/${f.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 hover:bg-[color:var(--faint)]">
            <div className="min-w-[220px] flex-1">
              <p className="text-[14px] font-medium text-[color:var(--ink)]">{f.procedure}{f.caseType === "Emergency" && <span className="ml-2"><Pill tone="red">Emergency</Pill></span>}</p>
              <p className="text-[12px] text-[color:var(--ink-soft)]">
                {showPatient ? `${f.patientName} · ${f.uhid} · ${f.ipdNo} · ${f.ward} · ` : ""}{dmy(f.surgeryDate)}{f.surgeon ? ` · ${f.surgeon}` : ""} · {f.fileNo}
              </p>
            </div>
            <SheetChips completed={f.completed} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** `admissionId` fixes the patient (from their chart); without it the user picks any inpatient. */
export function NewOtFileDialog({ admissionId, onClose }: { admissionId?: number; onClose: () => void }) {
  const router = useRouter();
  const { item: options } = useItem<OtFileOptionsDTO>("/ot/files/options");
  const { run, loading, error } = useMutation();
  const [picked, setPicked] = useState(admissionId ? String(admissionId) : "");
  const [bookingId, setBookingId] = useState("");
  const [form, setForm] = useState<{ procedure?: string; surgeryDate?: string; caseType?: string; surgeonId?: string; anaesthetistId?: string; siteSide?: string }>({});
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  const admission = options?.admissions.find((a) => String(a.id) === picked);
  // A discharged patient isn't in the list, but their chart can still open sheets (the booking list is simply empty).
  const bookings = options?.bookings.filter((b) => admission && b.patientId === admission.patientId) ?? [];
  const booking = bookings.find((b) => String(b.id) === bookingId);
  const value = {
    procedure: form.procedure ?? booking?.surgery ?? "",
    surgeryDate: form.surgeryDate ?? booking?.date ?? todayLocal(),
    caseType: form.caseType ?? (booking?.caseType === "Emergency" ? "Emergency" : "Elective"),
    surgeonId: form.surgeonId ?? String(booking?.surgeonId ?? admission?.doctorId ?? ""),
    anaesthetistId: form.anaesthetistId ?? String(booking?.anaesthetistId ?? ""),
    siteSide: form.siteSide ?? "",
  };

  async function create() {
    let made: OtFileDTO | null = null;
    const ok = await attempt(run(async () => {
      made = await api.post<OtFileDTO>("/ot/files", {
        admissionId: Number(picked), bookingId: bookingId ? Number(bookingId) : null,
        ...form, procedure: value.procedure, surgeryDate: value.surgeryDate, caseType: value.caseType,
        surgeonId: value.surgeonId ? Number(value.surgeonId) : null, anaesthetistId: value.anaesthetistId ? Number(value.anaesthetistId) : null,
      });
    }));
    if (ok && made) router.push(`/ot-checklists/${(made as OtFileDTO).id}`);
  }

  const doctors = [{ value: "", label: "Not decided" }, ...(options?.doctors ?? []).map((d) => ({ value: String(d.id), label: d.name }))];
  return (
    <Modal open onClose={onClose} width={620} title="New OT sheets" subtitle="One set for one surgery. Patient details, allergies, vitals and signed consents fill in by themselves."
      footer={<DialogButtons onCancel={onClose} onConfirm={create} label="Create sheets" busyLabel="Creating…" loading={loading} disabled={!picked || value.procedure.trim().length < 2} />}>
      <div className="flex flex-col gap-4">
        {!admissionId && (
          <FormRow label="Inpatient" required>
            <SearchSelect placeholder="Search by name or IPD number…" value={picked} onChange={(v) => { setPicked(v); setBookingId(""); setForm({}); }}
              options={(options?.admissions ?? []).map((a) => ({ value: String(a.id), patientId: a.patientId ?? undefined, label: a.patientName, hint: `${a.uhid} ${a.ipdNo} ${a.ward}${a.bed ? ` · ${a.bed}` : ""}` }))} />
          </FormRow>
        )}
        {admission && admission.patientId == null && (
          <p className="rounded-[8px] bg-[#fff2d6] px-3 py-2 text-[13px] text-[#8a5300]">This admission isn&apos;t linked to a registered patient: the sheets can be filled, but consents can&apos;t be made or signed on them.</p>
        )}
        {bookings.length > 0 && (
          <FormRow label="From an OT booking" hint="Fills the surgery, date, theatre and team from the booking.">
            <FormSelect value={bookingId} onChange={(v) => { setBookingId(v); setForm({}); }}
              options={[{ value: "", label: "No booking" }, ...bookings.map((b) => ({ value: String(b.id), label: `${b.bookingNo || "Booking"} · ${b.surgery} · ${dmy(b.date)} ${b.time} · ${b.theatre}` }))]} />
          </FormRow>
        )}
        <FormRow label="Planned procedure" required><FormInput value={value.procedure} onChange={set("procedure")} placeholder="e.g. Laparoscopic cholecystectomy" maxLength={160} /></FormRow>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormRow label="Date of surgery"><FormInput type="date" value={value.surgeryDate} onChange={set("surgeryDate")} /></FormRow>
          <FormRow label="Elective / emergency"><FormSelect value={value.caseType} onChange={set("caseType")} options={OT_CASE_TYPES.map((c) => ({ value: c, label: c }))} /></FormRow>
          <FormRow label="Surgeon"><FormSelect value={value.surgeonId} onChange={set("surgeonId")} options={doctors} /></FormRow>
          <FormRow label="Anaesthetist"><FormSelect value={value.anaesthetistId} onChange={set("anaesthetistId")} options={doctors} /></FormRow>
          <FormRow label="Site / side"><FormInput value={value.siteSide} onChange={set("siteSide")} placeholder="e.g. Right knee" maxLength={80} /></FormRow>
        </div>
        <ErrorNote message={error?.message} />
      </div>
    </Modal>
  );
}
