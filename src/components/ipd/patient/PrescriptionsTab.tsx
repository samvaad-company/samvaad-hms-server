"use client";

/** Every prescription written for the admitted patient, newest first; each opens to show its medicines. */
import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useItem, useList } from "@/lib/api/hooks";
import { remarksOf, toPattern } from "@/lib/prescriptions/remarks";
import type { PrescriptionDTO } from "@/types/api";
import type { ChartCtx } from "@/components/ipd/patient/ui";

function Medicines({ id }: { id: number }) {
  const { item, loading } = useItem<PrescriptionDTO>(`/prescriptions/${id}`);
  if (!item) return <p className="text-[12px] text-[color:var(--ink-soft)]">{loading ? "Loading…" : "Could not be opened."}</p>;
  if (item.handwritten) return <p className="text-[12px] text-[color:var(--ink-soft)]">Handwritten: open the prescription to read it.</p>;
  return (
    <ul className="flex flex-col gap-1">
      {item.items.map((m) => (
        <li key={m.id} className="text-[13px] text-[color:var(--ink)]">
          <b>{m.medicineName}</b> {[m.dosage, toPattern(m.frequency), m.timing, m.duration].filter(Boolean).join(" · ")}
          <span className="block text-[12px] text-[color:var(--ink-soft)]">{remarksOf(m).line}</span>
        </li>
      ))}
    </ul>
  );
}

export function PrescriptionsTab({ ctx }: { ctx: ChartCtx }) {
  const patientId = ctx.record.patientRefId;
  const { items, loading } = useList<PrescriptionDTO>(patientId ? "/prescriptions" : null, { all: true, patient_id: patientId ?? 0 });
  const [open, setOpen] = useState<number | null>(null);
  const rows = [...items].sort((a, b) => b.id - a.id);
  if (rows.length === 0) return <p className="p-6 text-center text-[13px] text-[color:var(--ink-soft)]">{loading ? "Loading…" : "No prescriptions for this patient yet."}</p>;
  return (
    <div className="flex flex-col gap-2 p-3 sm:p-5">
      {rows.map((p) => (
        <div key={p.id} className="rounded-[10px] border border-[color:var(--line)]">
          <div className="flex flex-wrap items-center gap-3 px-4 py-3">
            <button type="button" onClick={() => setOpen(open === p.id ? null : p.id)} aria-expanded={open === p.id} className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left">
              {open === p.id ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              <span className="min-w-0">
                <span className="block text-[13px] font-medium text-[color:var(--ink)]">{p.diagnosis}</span>
                <span className="block text-[12px] text-[color:var(--ink-soft)]">{[p.rxNumber, p.date, p.doctor].filter(Boolean).join(" · ")}</span>
              </span>
            </button>
            <Link href={`/prescriptions/${p.id}`} className="text-[12px] text-[color:var(--brand)] hover:underline">Open</Link>
          </div>
          {open === p.id && <div className="border-t border-[color:var(--line)] px-4 py-3"><Medicines id={p.id} /></div>}
        </div>
      ))}
    </div>
  );
}
