"use client";

/** The "OT sheets" tab of an inpatient's chart. */
import { useState } from "react";
import { Plus } from "lucide-react";
import { useList } from "@/lib/api/hooks";
import { useAuth } from "@/lib/auth-context";
import { ErrorNote, primaryBtn } from "@/components/mrd/shared";
import { NewOtFileDialog, OtFileTable } from "@/components/ot-sheets/OtFiles";
import type { OtFileSummaryDTO } from "@/types/ot-sheets";

export function OtSheetsTab({ admissionId }: { admissionId: number }) {
  const { can } = useAuth();
  const [adding, setAdding] = useState(false);
  const { items, loading, error } = useList<OtFileSummaryDTO>("/ot/files", { admissionId });
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[color:var(--line)] px-5 py-3">
        <p className="text-[13px] text-[color:var(--ink-soft)]">One set of checklist, assessment, consents, anaesthesia record and operative notes per surgery.</p>
        {(can("nursing", "write") || can("ot", "write")) && <button type="button" onClick={() => setAdding(true)} className={primaryBtn}><Plus size={14} /> New OT sheets</button>}
      </div>
      <div className="px-5 pt-2"><ErrorNote message={error?.message} /></div>
      <OtFileTable files={items} loading={loading} showPatient={false} empty="No OT sheets for this admission yet." />
      {adding && <NewOtFileDialog admissionId={admissionId} onClose={() => setAdding(false)} />}
    </div>
  );
}
