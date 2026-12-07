"use client";

/** One surgery's OT sheets, grouped as before, during and after surgery. */
import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Pencil, Printer, ShieldAlert, Trash2 } from "lucide-react";
import { tw } from "@/lib/design-system";
import { api } from "@/lib/api/client";
import { useItem, useMutation } from "@/lib/api/hooks";
import { useAuth } from "@/lib/auth-context";
import { useBreadcrumb } from "@/lib/breadcrumb-context";
import { Modal } from "@/components/shared/Modal";
import { FormInput, FormRow, FormSelect, FormTextarea } from "@/components/shared/FormRow";
import { DialogButtons, ErrorNote, Pill, attempt, dmy, outlineBtn } from "@/components/mrd/shared";
import { ChecklistSheet, FieldSheet, SheetProvider } from "@/components/ot-sheets/Sheets";
import { ConsentSheet } from "@/components/ot-sheets/ConsentSheet";
import { useOtPrinter } from "@/components/ot-sheets/OtPrint";
import {
  OT_CASE_TYPES, OT_SHEETS, OT_SHEET_TITLE, OT_STAGES, OT_STAGE_SHEETS, sheetLocked, stageProgress,
  type OtFileDTO, type OtFileOptionsDTO, type OtSheetId, type OtStage,
} from "@/types/ot-sheets";

function CaseDialog({ file, onClose }: { file: OtFileDTO; onClose: () => void }) {
  const { item: options } = useItem<OtFileOptionsDTO>("/ot/files/options");
  const { run, loading, error } = useMutation();
  const h = file.header;
  const [form, setForm] = useState<Record<string, string>>({});
  const start: Record<string, string> = {
    procedure: h.procedure, diagnosis: h.diagnosis, siteSide: h.siteSide, otNo: h.otNo, caseType: h.caseType, surgeryDate: h.surgeryDate,
    surgeonId: String(h.surgeonId ?? ""), anaesthetistId: String(h.anaesthetistId ?? ""), risks: h.risks,
  };
  const v = (k: string) => form[k] ?? start[k];
  const set = (k: string) => (value: string) => setForm((f) => ({ ...f, [k]: value }));
  const doctors = [{ value: "", label: "Not decided" }, ...(options?.doctors ?? []).map((d) => ({ value: String(d.id), label: d.name }))];

  // Only what was changed is sent, so editing one box can't overwrite another someone else just filled.
  const save = async () => {
    const body = Object.fromEntries(Object.entries(form).filter(([k, value]) => value !== start[k])
      .map(([k, value]) => [k, k === "surgeonId" || k === "anaesthetistId" ? (value ? Number(value) : null) : value]));
    if (Object.keys(body).length === 0 || await attempt(run(() => api.patch(`/ot/files/${file.id}`, body)))) onClose();
  };

  return (
    <Modal open onClose={onClose} width={620} title="Case details" subtitle="Printed on top of the sheets and written into the consent forms."
      footer={<DialogButtons onCancel={onClose} onConfirm={save} label="Save" loading={loading} disabled={v("procedure").trim().length < 2} />}>
      <div className="flex flex-col gap-4">
        <FormRow label="Planned procedure" required><FormInput value={v("procedure")} onChange={set("procedure")} maxLength={160} /></FormRow>
        <FormRow label="Diagnosis"><FormInput value={v("diagnosis")} onChange={set("diagnosis")} maxLength={300} /></FormRow>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormRow label="Date of surgery"><FormInput type="date" value={v("surgeryDate")} onChange={set("surgeryDate")} /></FormRow>
          <FormRow label="Elective / emergency"><FormSelect value={v("caseType")} onChange={set("caseType")} options={OT_CASE_TYPES.map((c) => ({ value: c, label: c }))} /></FormRow>
          <FormRow label="Surgeon"><FormSelect value={v("surgeonId")} onChange={set("surgeonId")} options={doctors} /></FormRow>
          <FormRow label="Anaesthetist"><FormSelect value={v("anaesthetistId")} onChange={set("anaesthetistId")} options={doctors} /></FormRow>
          <FormRow label="Site / side"><FormInput value={v("siteSide")} onChange={set("siteSide")} maxLength={80} /></FormRow>
          <FormRow label="OT No."><FormInput value={v("otNo")} onChange={set("otNo")} maxLength={60} /></FormRow>
        </div>
        <FormRow label="Risks explained to the family" hint="Written into the surgery consent form."><FormTextarea value={v("risks")} onChange={set("risks")} /></FormRow>
        <ErrorNote message={error?.message} />
      </div>
    </Modal>
  );
}

const Fact = ({ label, value }: { label: string; value: string }) => (
  <div className="min-w-0">
    <dt className="text-[11px] uppercase tracking-wide text-[color:var(--ink-soft)]">{label}</dt>
    <dd className="break-words text-[13px] text-[color:var(--ink)]">{value || "—"}</dd>
  </div>
);

export default function OtFilePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { can, user } = useAuth();
  const { item: file, loading, error, reload } = useItem<OtFileDTO>(`/ot/files/${id}`);
  const [stage, setStage] = useState<OtStage>("before");
  const [picked, setPicked] = useState<OtSheetId>("checklist");
  const [dialog, setDialog] = useState<"" | "case" | "delete">("");
  const printer = useOtPrinter();
  const removal = useMutation();
  useBreadcrumb("/ot-checklists", "OT sheets", file?.patient.name ?? "Surgery");

  if (loading) return <div className={`${tw.gutterX} pt-10`}><p className="text-[14px] text-[color:var(--ink-soft)]">Loading…</p></div>;
  if (!file) return <div className={`${tw.gutterX} pt-10`}><ErrorNote message={error?.message ?? "These OT sheets were not found."} /></div>;

  const canFill = can("nursing", "write") || can("ot", "write");
  const sheets = OT_STAGE_SHEETS[stage];
  const sheet = sheets.includes(picked) ? picked : sheets[0];
  const p = file.patient;
  const h = file.header;
  const blank = Object.keys(file.entries).length === 0 && Object.keys(file.signoffs).length === 0;
  const canRemove = canFill && blank && (user?.role === "Super Admin" || user?.name === file.createdBy);

  return (
    <>
      <div className={`${tw.gutterX} mb-3 pt-5`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <Link href="/ot-checklists" aria-label="Back to OT sheets" className="mt-[3px] rounded-full p-1 text-[color:var(--ink-soft)] hover:bg-[color:var(--subtle)]"><ArrowLeft size={18} /></Link>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-[18px] font-semibold text-[color:var(--ink)]">{h.procedure}</h1>
                {h.caseType === "Emergency" && <Pill tone="red">Emergency</Pill>}
                <span className="font-mono text-[12px] text-[color:var(--ink-soft)]">{file.fileNo}</span>
              </div>
              <p className="text-[12px] text-[color:var(--ink-soft)]">
                {p.name} · {p.uhid} · <Link href={`/ipd/${file.admissionId}#ot`} className="text-[color:var(--brand)] hover:underline">{p.ipdNo}</Link> · {p.ward}{p.bed ? ` · Bed ${p.bed}` : ""} · {dmy(h.surgeryDate)}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canFill && <button type="button" className={outlineBtn} onClick={() => setDialog("case")}><Pencil size={13} /> Case details</button>}
            <button type="button" className={outlineBtn} onClick={() => void printer.print(file, [...OT_SHEETS])}><Printer size={13} /> Print all sheets</button>
            {canRemove && <button type="button" className={outlineBtn} onClick={() => setDialog("delete")}><Trash2 size={13} /> Remove</button>}
          </div>
        </div>

        <div className={`${tw.surface.card} ${tw.radius.card} mt-3 px-5 py-3`}>
          <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Fact label="Age / sex" value={[p.age != null ? `${p.age} y` : "", p.sex].filter(Boolean).join(" / ")} />
            <Fact label="Blood group" value={p.bloodGroup} />
            <Fact label="Admitted" value={`${dmy(p.admissionDate)}${p.admittingDoctor ? ` · ${p.admittingDoctor}` : ""}`} />
            <Fact label="Payer" value={p.payer} />
            <Fact label="Diagnosis" value={h.diagnosis} />
            <Fact label="Known illnesses" value={p.illnesses.join(", ")} />
            <Fact label="Surgeon / anaesthetist" value={`${h.surgeon || "Not decided"} / ${h.anaesthetist || "Not decided"}`} />
            <Fact label="Site / side · OT No." value={[h.siteSide, h.otNo].filter(Boolean).join(" · ")} />
          </dl>
          <p className={`mt-3 inline-flex items-center gap-1 rounded-full border px-3 py-[2px] text-[12px] ${p.allergyStatus === "" ? "border-[#f3cf7d] bg-[#fff2d6] text-[#8a5300]" : p.allergyStatus === "Has allergies" ? "border-[#f4a3ac] bg-[#ffe3e5] text-[#b3001b]" : "border-[#b9e5cd] bg-[#e6f7ee] text-[#0b7a47]"}`}>
            <ShieldAlert size={12} />{p.allergyStatus === "" ? "Allergies not assessed" : p.allergyStatus === "Has allergies" ? `Allergic: ${p.allergies}` : "No known allergies"}
          </p>
        </div>
      </div>

      <div className={`${tw.gutterX} mb-[30px]`}>
        <div className={`${tw.surface.card} ${tw.radius.card} overflow-hidden`} style={{ minHeight: 500 }}>
          <div role="tablist" aria-label="Stage of surgery" className="flex gap-1 overflow-x-auto border-b border-[color:var(--line)] px-3 sm:px-5">
            {OT_STAGES.map(({ id: s, label }) => {
              const n = stageProgress(file, s);
              return (
                <button key={s} type="button" role="tab" aria-selected={stage === s} onClick={() => setStage(s)}
                  className={`flex shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap border-b-2 px-3 py-[13px] text-[13px] ${stage === s ? "border-[color:var(--brand)] text-[color:var(--brand)]" : "border-transparent text-[color:var(--ink-soft)] hover:text-[color:var(--ink)]"}`}>
                  {label} <Pill tone={n.done === n.total ? "green" : "grey"}>{n.done} / {n.total}</Pill>
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
            <div className="flex flex-wrap gap-2">
              {sheets.map((s) => (
                <button key={s} type="button" aria-pressed={sheet === s} onClick={() => setPicked(s)}
                  className={`h-[30px] cursor-pointer rounded-full border px-3 text-[12px] ${sheet === s ? "border-[color:var(--ink)] bg-[color:var(--ink)] text-white" : "border-[color:var(--line)] bg-[color:var(--surface)] text-[color:var(--ink)] hover:bg-[color:var(--subtle)]"}`}>
                  {sheetLocked(file.signoffs, s) ? "✓ " : ""}{OT_SHEET_TITLE[s]}
                </button>
              ))}
            </div>
            {sheet !== "consent-surgery" && sheet !== "consent-anaesthesia" && <button type="button" className={outlineBtn} onClick={() => void printer.print(file, [sheet])}><Printer size={13} /> Print this sheet</button>}
          </div>
          {sheet === "consent-surgery" || sheet === "consent-anaesthesia" ? (
            <div className="px-5 pb-5"><ConsentSheet key={sheet} file={file} role={sheet === "consent-surgery" ? "surgery" : "anaesthesia"} reload={reload} /></div>
          ) : (
            <SheetProvider key={file.id} file={file} canFill={canFill}>
              <div className="px-5 pb-2">{sheet === "checklist" ? <ChecklistSheet key={stage} stage={stage} /> : <FieldSheet key={sheet} sheet={sheet} />}</div>
            </SheetProvider>
          )}
        </div>
      </div>

      {dialog === "case" && <CaseDialog file={file} onClose={() => setDialog("")} />}
      {dialog === "delete" && (
        <Modal open onClose={() => setDialog("")} width={440} title="Remove these sheets" subtitle="Nothing has been filled in on them yet."
          footer={<DialogButtons onCancel={() => setDialog("")} label="Remove" danger loading={removal.loading}
            onConfirm={async () => { if (await attempt(removal.run(() => api.del(`/ot/files/${file.id}`)))) router.push("/ot-checklists"); }} />}>
          <p className="text-[13px]">{file.fileNo} · {h.procedure} for {p.name}</p>
          <div className="mt-3"><ErrorNote message={removal.error?.message} /></div>
        </Modal>
      )}
      {printer.node}
    </>
  );
}
