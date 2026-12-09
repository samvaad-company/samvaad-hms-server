"use client";
import Link from "next/link";
import { get } from "@/lib/api";
import type { Overview } from "@/lib/types";
import { Badge, Notice, Stat, SUB_BADGE, useLoad } from "@/components/ui";
import { dayLabel, inr, tokens, monthLabel } from "@/lib/format";

export default function OverviewPage() {
  const { data, error } = useLoad(() => get<Overview>("/overview"));
  return (
    <>
      <h1>Overview</h1>
      <p className="sub">Every hospital on the platform, at a glance.</p>
      <Notice error={error} />
      {data && (
        <>
          <div className="grid g4" style={{ marginBottom: 16 }}>
            <Stat label="Hospitals" value={data.hospitals.total} />
            <Stat label="Disabled or blocked" value={data.hospitals.disabled + data.hospitals.blockedByBilling} tone={data.hospitals.disabled + data.hospitals.blockedByBilling ? "bad" : undefined} />
            <Stat label="Up for renewal" value={data.billing.expiringSoon} tone={data.billing.expiringSoon ? "warn" : undefined} />
            <Stat label="Hospitals with overdue invoices" value={data.billing.overdue} tone={data.billing.overdue ? "bad" : undefined} />
            <Stat label="Outstanding" value={inr(data.billing.outstanding)} />
            <Stat label={`AI cost · ${monthLabel(data.ai.month)}`} value={inr(data.ai.costInr)} />
            <Stat label="AI tokens this month" value={tokens(data.ai.tokens)} />
            <Stat label="No subscription set" value={data.billing.noSubscription} />
          </div>
          <div className="grid g2">
            <section className="card">
              <h2>Renewals due</h2>
              {data.renewals.length === 0 ? <p className="muted">Nothing is due in the next 30 days.</p> : (
                <div className="table-wrap"><table><thead><tr><th>Hospital</th><th>Expires</th><th>Status</th></tr></thead><tbody>
                  {data.renewals.map((h) => { const s = h.billing.subscription!; const b = SUB_BADGE[s.state]; return (
                    <tr key={h.id}><td><Link href={`/hospitals/${h.id}`}>{h.name}</Link></td><td className="nowrap">{s.expiresOn}<div className="muted small">{dayLabel(s.daysLeft)}</div></td><td><Badge tone={b.tone}>{b.label}</Badge></td></tr>
                  ); })}
                </tbody></table></div>
              )}
              <p style={{ marginTop: 10 }}><Link href="/billing">Open billing →</Link></p>
            </section>
            <section className="card">
              <h2>Highest AI cost · {monthLabel(data.ai.month)}</h2>
              {data.ai.top.every((t) => t.tokens === 0) ? <p className="muted">No AI use recorded yet this month.</p> : (
                <div className="table-wrap"><table><thead><tr><th>Hospital</th><th className="r">Tokens</th><th className="r">Cost</th></tr></thead><tbody>
                  {data.ai.top.filter((t) => t.tokens > 0).map((t) => <tr key={t.hospitalId}><td><Link href={`/hospitals/${t.hospitalId}`}>{t.hospitalName}</Link></td><td className="r">{tokens(t.tokens)}</td><td className="r">{inr(t.costInr)}</td></tr>)}
                </tbody></table></div>
              )}
              <p style={{ marginTop: 10 }}><Link href="/ai-usage">All hospitals →</Link></p>
            </section>
          </div>
        </>
      )}
    </>
  );
}
