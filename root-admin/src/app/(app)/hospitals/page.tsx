"use client";
import Link from "next/link";
import { useState } from "react";
import { get } from "@/lib/api";
import type { Hospital } from "@/lib/types";
import { AccessBadge, Badge, Notice, PAY_BADGE, SUB_BADGE, useLoad } from "@/components/ui";
import { dayLabel } from "@/lib/format";

export default function HospitalsPage() {
  const { data, error } = useLoad(() => get<Hospital[]>("/hospitals"));
  const [q, setQ] = useState("");
  const rows = (data ?? []).filter((h) => `${h.name} ${h.code} ${h.city}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <h1>Hospitals & modules</h1>
      <p className="sub">Open a hospital to disable it, switch modules on or off, or manage its subscription.</p>
      <Notice error={error} />
      <div className="card">
        <div className="field" style={{ maxWidth: 320 }}><input placeholder="Search by name, code or city" aria-label="Search hospitals" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div className="table-wrap"><table>
          <thead><tr><th>Hospital</th><th>Access</th><th className="r">Modules</th><th className="r">Logins</th><th>Subscription</th><th>Payments</th></tr></thead>
          <tbody>
            {rows.map((h) => { const s = h.billing.subscription; const sb = s ? SUB_BADGE[s.state] : SUB_BADGE.none; const pb = PAY_BADGE[h.billing.paymentStatus]; return (
              <tr key={h.id}>
                <td><Link href={`/hospitals/${h.id}`}><b>{h.name}</b></Link><div className="muted small">{h.code} · {[h.city, h.state].filter(Boolean).join(", ")}</div></td>
                <td><AccessBadge h={h} />{h.blockedReason && <div className="muted small">{h.blockedReason}</div>}</td>
                <td className="r">{h.modulesEnabled} / {h.modulesTotal}</td>
                <td className="r">{h.users}</td>
                <td><Badge tone={sb.tone}>{sb.label}</Badge>{s && <div className="muted small">{s.plan} · {s.expiresOn} ({dayLabel(s.daysLeft)})</div>}</td>
                <td><Badge tone={pb.tone}>{pb.label}</Badge>{h.billing.outstanding > 0 && <div className="muted small">₹{h.billing.outstanding.toLocaleString("en-IN")} due</div>}</td>
              </tr>
            ); })}
            {data && rows.length === 0 && <tr><td colSpan={6} className="muted">No hospitals match.</td></tr>}
          </tbody>
        </table></div>
      </div>
    </>
  );
}
