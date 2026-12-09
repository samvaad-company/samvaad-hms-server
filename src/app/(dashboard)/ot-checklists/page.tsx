"use client";

/** The OT sheets section: every surgery's sheets across the inpatients, and where a new set is opened. */
import { useState } from "react";
import { ClipboardList, Plus, Search } from "lucide-react";
import { useList } from "@/lib/api/hooks";
import { useAuth } from "@/lib/auth-context";
import { ErrorNote, MrdShell, primaryBtn } from "@/components/mrd/shared";
import { inputCls } from "@/components/ipd/nurse/shared";
import { NewOtFileDialog, OtFileTable } from "@/components/ot-sheets/OtFiles";
import type { OtFileSummaryDTO } from "@/types/ot-sheets";

export default function OtChecklistsPage() {
  const { can } = useAuth();
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const { items, loading, error } = useList<OtFileSummaryDTO>("/ot/files", q.trim() ? { q: q.trim() } : undefined);
  const canFill = can("nursing", "write") || can("ot", "write");

  return (
    <>
      <MrdShell icon={<ClipboardList size={18} />} title="OT sheets" note="Checklist, assessment, consents, anaesthesia record and operative notes for each surgery"
        right={canFill ? <button type="button" onClick={() => setAdding(true)} className={primaryBtn}><Plus size={14} /> New OT sheets</button> : undefined}>
        <div className="border-b border-[color:var(--line)] px-5 py-3">
          <label className="relative block max-w-[360px]">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[color:var(--ink-soft)]" />
            <input aria-label="Search OT sheets" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search patient, UHID, IPD number or surgery…" className={`${inputCls} w-full pl-8`} />
          </label>
        </div>
        <div className="px-5 pt-2"><ErrorNote message={error?.message} /></div>
        <OtFileTable files={items} loading={loading} empty={q.trim() ? "Nothing matches that search." : "No OT sheets yet. Open a set for an inpatient who is going to surgery."} />
      </MrdShell>
      {adding && <NewOtFileDialog onClose={() => setAdding(false)} />}
    </>
  );
}
