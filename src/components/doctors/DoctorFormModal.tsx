"use client";

import { useState } from "react";
import { FileCheck2, Upload } from "lucide-react";
import { api } from "@/lib/api/client";
import { useMutation } from "@/lib/api/hooks";
import { Modal } from "@/components/shared/Modal";
import { FormRow, FormInput, FormSelect } from "@/components/shared/FormRow";
import type { DoctorDTO } from "@/types/api";

const SPECIALTIES = ["General Physician","Paediatrician","Cardiologist","Neurologist","Orthopaedic Surgeon","Dermatologist","Gastroenterologist","Endocrinologist","Pulmonologist","Physiotherapist"];
const DEPARTMENTS = ["OPD","Paediatrics","Cardiology","Neurology","Ortho","Skin","Surgery","Internal Med","Respiratory","Rehab"];
const STATUS_OPTS = [{ value: "Active", label: "Active" }, { value: "In OPD", label: "In OPD" }, { value: "On Leave", label: "On Leave" }];

/** The list plus the value already saved, so editing a doctor whose value isn't a stock option doesn't blank it. */
const withCurrent = (list: string[], current?: string) =>
  (current && !list.includes(current) ? [...list, current] : list).map((v) => ({ value: v, label: v }));

const CERTIFICATES = [["registration", "Registration certificate"], ["degree", "Degree certificate"]] as const;
type Kind = (typeof CERTIFICATES)[number][0];
const MAX_BYTES = 5 * 1024 * 1024;

async function upload(doctorId: number, kind: Kind, file: File) {
  const body = new FormData();
  body.append("file", file);
  const res = await fetch(`/api/doctors/${doctorId}/certificates/${kind}`, { method: "POST", body, credentials: "same-origin" });
  if (!res.ok) {
    const json = await res.json().catch(() => null);
    throw new Error(json?.error?.message ?? "The upload failed");
  }
}

const EMPTY = { name: "", specialty: "", department: "", phone: "", experience: "", status: "Active" };

/** Add a doctor, or edit one when `doctor` is given. The form only exists while open, so it always starts from the saved details. */
export function DoctorFormModal(props: {
  open: boolean;
  doctor?: DoctorDTO | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  return props.open ? <DoctorForm key={props.doctor?.id ?? "new"} {...props} /> : null;
}

function DoctorForm({
  open,
  doctor,
  onClose,
  onSaved,
}: {
  open: boolean;
  doctor?: DoctorDTO | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const editing = !!doctor;
  const { run, loading, error } = useMutation();
  const [form, setForm] = useState(() => doctor
    ? { name: doctor.name, specialty: doctor.specialty, department: doctor.department, phone: doctor.phone, experience: doctor.experience, status: doctor.status }
    : EMPTY);
  const set = (k: keyof typeof EMPTY, v: string) => setForm((prev) => ({ ...prev, [k]: v }));

  const [files, setFiles] = useState<Partial<Record<Kind, File>>>({});
  const [uploadError, setUploadError] = useState("");
  const [uploading, setUploading] = useState(false);
  // Set once a new doctor is saved, so trying again after a failed upload doesn't add them twice.
  const [savedId, setSavedId] = useState(doctor?.id ?? null);
  const tooBig = Object.values(files).some((f) => f && f.size > MAX_BYTES);

  async function save() {
    setUploadError("");
    let saved: DoctorDTO | undefined;
    try {
      saved = await run(() => (savedId ? api.patch<DoctorDTO>(`/doctors/${savedId}`, form) : api.post<DoctorDTO>("/doctors", form)));
    } catch { return; } // the message is shown
    const id = savedId ?? saved?.id;
    if (!id) return;
    setSavedId(id);
    setUploading(true);
    try {
      for (const [kind] of CERTIFICATES) {
        const file = files[kind];
        if (file) await upload(id, kind, file);
      }
    } catch (e) {
      setUploadError(`The doctor is saved, but a certificate was not uploaded: ${(e as Error).message}`);
      onSaved();
      return;
    } finally { setUploading(false); }
    onSaved();
    onClose();
  }

  return (
    <Modal open={open} onClose={onClose} title={editing ? "Edit Doctor" : "Add Doctor"}
      footer={
        <>
          <button onClick={onClose} className="text-[13px] font-normal text-[color:var(--ink-soft)] border border-[color:var(--line)] px-5 py-[8px] rounded-full hover:bg-[color:var(--subtle)] transition-colors">Cancel</button>
          <button onClick={save} disabled={loading || uploading || tooBig || !form.name.trim()}
            className="text-[13px] font-normal text-white bg-[color:var(--brand)] px-5 py-[8px] rounded-full hover:bg-[color:var(--brand-hover)] transition-colors disabled:opacity-50">
            {loading || uploading ? "Saving…" : editing ? "Save changes" : "Add Doctor"}
          </button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-4">
        <div className="col-span-2"><FormRow label="Full Name *"><FormInput placeholder="Dr. First Last" value={form.name} onChange={(v) => set("name", v)} /></FormRow></div>
        <FormRow label="Specialty *"><FormSelect placeholder="Select specialty" value={form.specialty} onChange={(v) => set("specialty", v)} options={withCurrent(SPECIALTIES, form.specialty)} /></FormRow>
        <FormRow label="Department *"><FormSelect placeholder="Select dept" value={form.department} onChange={(v) => set("department", v)} options={withCurrent(DEPARTMENTS, form.department)} /></FormRow>
        <FormRow label="Phone *"><FormInput placeholder="+91 XXXXX XXXXX" type="tel" value={form.phone} onChange={(v) => set("phone", v)} /></FormRow>
        <FormRow label="Experience"><FormInput placeholder="e.g. 10 yrs" value={form.experience} onChange={(v) => set("experience", v)} /></FormRow>
        <FormRow label="Status"><FormSelect placeholder="Select status" value={form.status} onChange={(v) => set("status", v)} options={STATUS_OPTS} /></FormRow>
        {CERTIFICATES.map(([kind, label]) => {
          const file = files[kind];
          const saved = doctor?.certificates?.[kind];
          const large = (file?.size ?? 0) > MAX_BYTES;
          return (
            <div key={kind} className="col-span-2">
              <FormRow label={label} error={large ? "Too large: 5 MB at most." : undefined}>
                {/* Looks like the dropdowns above; the whole box opens the file picker. */}
                <label className={`flex h-[42px] w-full cursor-pointer items-center gap-[10px] rounded-[8px] border bg-[color:var(--subtle)] px-[14px] transition-colors hover:border-[color:var(--brand)] hover:bg-[color:var(--surface)] focus-within:border-[color:var(--brand)] ${large ? "border-[#ff0004]" : "border-[color:var(--line)]"}`}>
                  {file || saved ? <FileCheck2 size={16} className="shrink-0 text-[color:var(--brand)]" /> : <Upload size={16} className="shrink-0 text-[color:var(--ink-soft)]" />}
                  <span className={`min-w-0 flex-1 truncate text-[14px] ${file || saved ? "text-[color:var(--ink)]" : "text-[color:var(--ink-soft)]"}`}>
                    {file?.name ?? saved ?? "Upload PDF or photo (max 5 MB)"}
                  </span>
                  <input type="file" aria-label={label} className="sr-only" accept="application/pdf,image/png,image/jpeg,image/webp"
                    onChange={(e) => { setUploadError(""); setFiles((prev) => ({ ...prev, [kind]: e.target.files?.[0] })); }} />
                </label>
                {saved && (
                  <a href={`/api/doctors/${doctor!.id}/certificates/${kind}`} target="_blank" rel="noreferrer" className="self-start text-[12px] text-[color:var(--brand)] underline">View uploaded file</a>
                )}
              </FormRow>
            </div>
          );
        })}
        {uploadError && <div className="col-span-2 text-[13px] text-[#ff0004] bg-[#ffe9e9] rounded-[8px] px-3 py-2">{uploadError}</div>}
        {error && <div className="col-span-2 text-[13px] text-[#ff0004] bg-[#ffe9e9] rounded-[8px] px-3 py-2">{error.message}</div>}
      </div>
    </Modal>
  );
}
