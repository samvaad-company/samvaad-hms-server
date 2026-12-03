"use client";

import { useState } from "react";
import Link from "next/link";
import { tw } from "@/lib/design-system";
import { useList } from "@/lib/api/hooks";
import type { DischargeSummaryListItem } from "@/types/discharge-summary";

export default function DischargeSummariesPage() {
  const { items, loading } = useList<DischargeSummaryListItem>("/discharge-summaries");
  const [q, setQ] = useState("");
  const shown = items.filter((a) => `${a.patientName} ${a.uhid} ${a.admissionNo} ${a.doctor}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <>
      <div className={`${tw.gutterX} pt-4 pb-3`}>
        <h1 className="text-[24px] font-medium leading-[28px] text-[color:var(--ink)]">Discharge summaries</h1>
        <p className="text-[13px] font-light text-[color:var(--ink-soft)]">Write, print and download the discharge summary of each admission.</p>
      </div>
      <div className={`${tw.gutterX} mb-[30px]`}>
        <div className={`${tw.surface.card} ${tw.radius.card} p-4`}>
          <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" placeholder="Search by patient, UHID, admission no. or doctor…"
            className="mb-3 h-[38px] w-full rounded-[8px] border border-[color:var(--line)] bg-[color:var(--subtle)] px-3 text-[13px] text-[color:var(--ink)] focus:outline-none focus:border-[color:var(--brand)]" />
          {shown.length === 0 ? <p className="py-8 text-center text-[13px] text-[color:var(--ink-soft)]">{loading ? "Loading…" : "No admissions found."}</p> : shown.map((a) => (
            <Link key={a.admissionId} href={`/ipd/${a.admissionId}/discharge-summary`} className="flex flex-wrap items-center gap-3 border-t border-[color:var(--subtle-2)] px-1 py-3 text-[13px] hover:bg-[color:var(--subtle)]">
              <span className="min-w-[180px] flex-1">
                <b className="text-[color:var(--ink)]">{a.patientName}</b>
                <span className="block text-[12px] text-[color:var(--ink-soft)]">{[a.uhid, a.admissionNo].filter(Boolean).join(" · ")}</span>
              </span>
              <span className="text-[12px] text-[color:var(--ink-soft)]">Admitted {a.admittedOn} · {a.ward} · {a.doctor}</span>
              <span className="text-[12px] text-[color:var(--ink-soft)]">{a.admissionStatus}</span>
              <span className={`rounded-full border px-3 py-[2px] text-[12px] ${a.summaryStatus === "Final" ? "border-[#b9e5cd] bg-[#e6f7ee] text-[#0b7a47]" : a.summaryStatus === "Draft" ? "border-[#f3cf7d] bg-[#fff6dd] text-[#8a5300]" : "border-[color:var(--line)] text-[color:var(--ink-soft)]"}`}>{a.summaryStatus}</span>
            </Link>
          ))}
        </div>
      </div>
    </>
  );
}
