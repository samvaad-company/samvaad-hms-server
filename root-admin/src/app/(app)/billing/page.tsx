"use client";
import Link from "next/link";
import { useState } from "react";
import { get } from "@/lib/api";
import type { BillingBoard, Hospital } from "@/lib/types";
import { Badge, Notice, PAY_BADGE, Stat, SUB_BADGE, useLoad } from "@/components/ui";
import { dayLabel, inr } from "@/lib/format";

const FILTERS = [["all", "All hospitals"], ["overdue", "Overdue"], ["pending", "Pending"], ["paid", "Paid"], ["none", "No invoices"]] as const;

export default function BillingPage() {
  const [win, setWin] = useState(30);
  const { data, error } = useLoad(() => get<BillingBoard>(`/billing?window=${win}`), [win]);
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("all");
  const rows = (data?.hospitals ?? []).filter((h) => filter === "all" || h.billing.paymentStatus === filter);
  const renew = (h: Hospital) => { const s = h.billing.subscription!; const b = SUB_BADGE[s.state]; return (
    <tr key={h.id}><td><Link href={`/hospitals/${h.id}`}><b>{h.name}</b></Link></td><td>{s.plan}</td><td className="nowrap">{s.expiresOn}</td><td>{dayLabel(s.daysLeft)}</td><td><Badge tone={b.tone}>{b.label}</Badge>{s.enforce && s.state === "expired" && s.blockOn && <div className="muted small">blocked from {s.blockOn}</div>}</td><td className="r">{inr(s.amount)}</td><td><Link href={`/hospitals/${h.id}`}>Renew →</Link></td></tr>
  ); };
  return (
    <>
      <h1>Billing & renewals</h1>
      <p className="sub">Who has paid, who is pending or overdue, and whose subscription is about to end.</p>
      <Notice error={error} />
      {data && (
        <>
          <div className="grid g4" style={{ marginBottom: 16 }}>
            <Stat label="Paid up" value={data.totals.paid} tone="ok" /><Stat label="Pending" value={data.totals.pending} tone={data.totals.pending ? "warn" : undefined} />
            <Stat label="Overdue" value={data.totals.overdue} tone={data.totals.overdue ? "bad" : undefined} /><Stat label="Outstanding" value={inr(data.totals.outstanding)} />
            <Stat label="Blocked for expiry" value={data.totals.blockedByBilling} tone={data.totals.blockedByBilling ? "bad" : undefined} /><Stat label="No subscription set" value={data.totals.noSubscription} />
          </div>
          <section className="card">
            <div className="row" style={{ alignItems: "center", marginBottom: 8 }}>
              <h2 style={{ margin: 0 }}>Up for renewal</h2>
              <div style={{ flex: "0 0 220px" }}><label htmlFor="win">Expiring within</label><select id="win" value={win} onChange={(e) => setWin(Number(e.target.value))}>{[7, 15, 30, 60, 90].map((d) => <option key={d} value={d}>{d} days</option>)}</select></div>
            </div>
            {data.renewals.length === 0 ? <p className="muted">No subscription ends within {win} days and none has lapsed.</p> : (
              <div className="table-wrap"><table><thead><tr><th>Hospital</th><th>Plan</th><th>Expires</th><th>When</th><th>Status</th><th className="r">Price / cycle</th><th /></tr></thead><tbody>{data.renewals.map(renew)}</tbody></table></div>
            )}
          </section>
          <section className="card">
            <div className="tabs" role="tablist">{FILTERS.map(([k, label]) => <button key={k} role="tab" aria-selected={filter === k} className={filter === k ? "on" : ""} onClick={() => setFilter(k)}>{label}</button>)}</div>
            <div className="table-wrap"><table><thead><tr><th>Hospital</th><th>Payments</th><th className="r">Outstanding</th><th>Last payment</th><th>Subscription</th></tr></thead><tbody>
              {rows.map((h) => { const pb = PAY_BADGE[h.billing.paymentStatus]; const s = h.billing.subscription; const sb = s ? SUB_BADGE[s.state] : SUB_BADGE.none; return (
                <tr key={h.id}><td><Link href={`/hospitals/${h.id}`}>{h.name}</Link></td><td><Badge tone={pb.tone}>{pb.label}</Badge>{h.billing.overdueInvoices > 0 && <span className="muted small"> {h.billing.overdueInvoices} overdue</span>}</td><td className="r">{inr(h.billing.outstanding)}</td><td>{h.billing.lastPaymentOn ?? "—"}</td><td><Badge tone={sb.tone}>{sb.label}</Badge>{s && <span className="muted small"> {s.expiresOn}</span>}</td></tr>
              ); })}
              {rows.length === 0 && <tr><td colSpan={5} className="muted">No hospitals in this view.</td></tr>}
            </tbody></table></div>
          </section>
        </>
      )}
    </>
  );
}
