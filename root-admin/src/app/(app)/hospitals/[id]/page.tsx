"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Fragment, useState } from "react";
import { get, post, put, errorText } from "@/lib/api";
import type { HospitalDetail, ModuleState, Subscription } from "@/lib/types";
import { AccessBadge, Badge, Notice, PAY_BADGE, Stat, SUB_BADGE, Switch, useLoad } from "@/components/ui";
import { dayLabel, inr, monthLabel, num, tokens, when } from "@/lib/format";

const TABS = ["Access & modules", "Billing", "AI usage"] as const;
const CYCLES = ["monthly", "quarterly", "half-yearly", "yearly"];
const METHODS = ["Bank transfer", "UPI", "Cheque", "Cash", "Card", "Other"];

export default function HospitalPage() {
  const id = Number(useParams<{ id: string }>().id);
  const { data, error, reload } = useLoad(() => get<HospitalDetail>(`/hospitals/${id}`), [id]);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Access & modules");
  if (!data) return <><p><Link href="/hospitals">← Hospitals</Link></p><Notice error={error} />{!error && <p className="muted">Loading…</p>}</>;
  const h = data.hospital;
  return (
    <>
      <p style={{ margin: 0 }}><Link href="/hospitals">← Hospitals</Link></p>
      <div className="row" style={{ margin: "6px 0 16px", alignItems: "center" }}>
        <div style={{ flex: "1 1 300px" }}><h1>{h.name}</h1><div className="muted">{h.code} · {[h.city, h.state].filter(Boolean).join(", ")} · {h.users} logins</div></div>
        <AccessBadge h={h} />
      </div>
      <Notice error={error} />
      <div className="tabs" role="tablist">{TABS.map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>{t}</button>)}</div>
      {tab === "Access & modules" && <AccessTab d={data} reload={reload} />}
      {tab === "Billing" && <BillingTab d={data} reload={reload} />}
      {tab === "AI usage" && <AiTab d={data} />}
    </>
  );
}

function AccessTab({ d, reload }: { d: HospitalDetail; reload: () => void }) {
  const h = d.hospital;
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [msg, setMsg] = useState<{ err?: string; ok?: string }>({});
  const [busy, setBusy] = useState(false);
  const [modules, setModules] = useState<ModuleState[]>(d.modules);
  const [saving, setSaving] = useState<string | null>(null);

  async function setStatus(status: "Active" | "Paused") {
    setBusy(true); setMsg({});
    try { await post(`/hospitals/${h.id}/status`, { status, reason }); setMsg({ ok: status === "Paused" ? "Hospital disabled. Its staff and patient app are refused from now on." : "Hospital enabled again." }); setConfirming(false); setReason(""); reload(); }
    catch (e) { setMsg({ err: errorText(e) }); }
    setBusy(false);
  }
  async function toggle(keys: string[], enabled: boolean) {
    setSaving(keys.join()); setMsg({});
    const prev = modules;
    setModules(modules.map((m) => (keys.includes(m.key) ? { ...m, enabled } : m)));
    try { setModules(await put<ModuleState[]>(`/hospitals/${h.id}/modules`, { modules: Object.fromEntries(keys.map((k) => [k, enabled])) })); }
    catch (e) { setModules(prev); setMsg({ err: errorText(e) }); }
    setSaving(null);
  }

  const groups = [...new Set(modules.map((m) => m.group))];
  const enabledCount = modules.filter((m) => m.enabled).length;
  const removed = h.status === "Removed";
  return (
    <>
      <Notice error={msg.err} ok={msg.ok} />
      <section className="card">
        <h2>Use of the HMS</h2>
        {h.blockedCode === "SUBSCRIPTION_EXPIRED" && <div className="msg err">Blocked automatically: {h.blockedReason}. Renew it under Billing to reopen the hospital.</div>}
        {h.status === "Paused" ? (
          <>
            <p>This hospital is <b>disabled</b>{h.disabledReason ? <> — “{h.disabledReason}”</> : null}{h.disabledAt ? <span className="muted"> (since {when(h.disabledAt)})</span> : null}. Its staff cannot sign in, sessions already open are refused, and the patient app is refused.</p>
            <button className="primary" disabled={busy} onClick={() => void setStatus("Active")}>Enable this hospital</button>
          </>
        ) : removed ? <p className="muted">This hospital was removed and cannot be changed here.</p> : !confirming ? (
          <>
            <p>This hospital is <b>active</b>. Disabling it refuses its staff and its patient app straight away; no data is deleted.</p>
            <button className="danger" onClick={() => setConfirming(true)}>Disable this hospital…</button>
          </>
        ) : (
          <>
            <div className="field"><label htmlFor="reason">Reason (shown to the hospital’s staff)</label><input id="reason" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Subscription ended" autoFocus /></div>
            <div className="row" style={{ justifyContent: "flex-start" }}>
              <button className="danger" disabled={busy || !reason.trim()} onClick={() => void setStatus("Paused")}>Disable {h.name}</button>
              <button onClick={() => setConfirming(false)}>Cancel</button>
            </div>
          </>
        )}
      </section>
      <section className="card">
        <div className="row" style={{ alignItems: "center", marginBottom: 6 }}>
          <div><h2 style={{ margin: 0 }}>Modules</h2><span className="muted">{enabledCount} of {modules.length} on. A module that is off is refused by the server and hidden from the hospital’s menu.</span></div>
          <button disabled={!!saving || enabledCount === modules.length} onClick={() => void toggle(modules.filter((m) => !m.enabled).map((m) => m.key), true)}>Turn all on</button>
        </div>
        {groups.map((g) => { const list = modules.filter((m) => m.group === g); return (
          <div className="modgroup" key={g}>
            <h3>{g}</h3>
            <div className="mods">
              {list.map((m) => (
                <div key={m.key} className={`mod ${m.enabled ? "" : "off"}`}>
                  <div><b>{m.label}</b><span>{m.description}</span></div>
                  <Switch checked={m.enabled} disabled={saving === m.key} label={`${m.label} for ${h.name}`} onChange={(v) => void toggle([m.key], v)} />
                </div>
              ))}
            </div>
          </div>
        ); })}
        <p className="muted small">Patients, doctors, staff, settings and the audit register are always on.</p>
      </section>
    </>
  );
}

function BillingTab({ d, reload }: { d: HospitalDetail; reload: () => void }) {
  const h = d.hospital;
  const b = h.billing;
  const s = b.subscription;
  const [msg, setMsg] = useState<{ err?: string; ok?: string }>({});
  const run = async (fn: () => Promise<unknown>, ok: string) => { setMsg({}); try { await fn(); setMsg({ ok }); reload(); return true; } catch (e) { setMsg({ err: errorText(e) }); return false; } };
  const sb = s ? SUB_BADGE[s.state] : SUB_BADGE.none;
  const pb = PAY_BADGE[b.paymentStatus];
  return (
    <>
      <Notice error={msg.err} ok={msg.ok} />
      <div className="grid g4" style={{ marginBottom: 16 }}>
        <div className="stat"><span>Subscription</span><b style={{ fontSize: 16 }}><Badge tone={sb.tone}>{sb.label}</Badge></b>{s && <span>{s.plan} · {inr(s.amount)} / {s.cycle}</span>}</div>
        <div className="stat"><span>Expires</span><b style={{ fontSize: 18 }}>{s ? s.expiresOn : "—"}</b>{s && <span>{dayLabel(s.daysLeft)}{s.blockOn && s.state !== "blocked" && s.enforce ? ` · blocked from ${s.blockOn}` : ""}</span>}</div>
        <div className="stat"><span>Payments</span><b style={{ fontSize: 16 }}><Badge tone={pb.tone}>{pb.label}</Badge></b><span>{b.lastPaymentOn ? `last paid ${b.lastPaymentOn}` : "no payment yet"}</span></div>
        <Stat label="Outstanding" value={inr(b.outstanding)} tone={b.outstanding ? "warn" : undefined} />
      </div>
      <div className="grid g2">
        <SubscriptionForm s={s} onSave={(v) => run(() => put(`/hospitals/${h.id}/subscription`, v), "Subscription saved.")} />
        <RenewForm s={s} onRenew={(v) => run(() => post(`/hospitals/${h.id}/renew`, v), "Renewed — the new expiry date is set.")} />
      </div>
      <section className="card">
        <h2>Invoices</h2>
        <InvoiceTable d={d} onPay={(v) => run(() => post(`/hospitals/${h.id}/payments`, v), "Payment recorded.")} />
        <NewInvoice onAdd={(v) => run(() => post(`/hospitals/${h.id}/invoices`, v), "Invoice created.")} />
      </section>
      <section className="card">
        <h2>Payments received</h2>
        {d.payments.length === 0 ? <p className="muted">None yet.</p> : (
          <div className="table-wrap"><table><thead><tr><th>Date</th><th>Invoice</th><th>Type</th><th>Method</th><th>Reference</th><th>By</th><th className="r">Amount</th></tr></thead><tbody>
            {d.payments.map((p) => <tr key={p.id}><td className="nowrap">{p.paidOn}</td><td>{p.billNumber || "—"}</td><td>{p.kind === "renewal" ? `Renewal ${p.periodFrom} → ${p.periodTo}` : "Payment"}</td><td>{p.method}</td><td>{p.reference || "—"}</td><td className="small muted">{p.recordedBy}</td><td className="r">{inr(p.amount)}</td></tr>)}
          </tbody></table></div>
        )}
      </section>
    </>
  );
}

function SubscriptionForm({ s, onSave }: { s: Subscription | null; onSave: (v: unknown) => Promise<boolean> }) {
  const [f, setF] = useState({ plan: s?.plan ?? "Standard", cycle: s?.cycle ?? "yearly", amount: String(s?.amount ?? ""), expiresOn: s?.expiresOn ?? "", graceDays: String(s?.graceDays ?? 7), enforce: s?.enforce ?? true, notes: s?.notes ?? "" });
  const set = (k: string, v: string | boolean) => setF({ ...f, [k]: v });
  return (
    <section className="card">
      <h2>Plan & expiry</h2>
      <form onSubmit={(e) => { e.preventDefault(); void onSave({ ...f, amount: Number(f.amount), graceDays: Number(f.graceDays) }); }}>
        <div className="row"><div className="field"><label htmlFor="plan">Plan</label><input id="plan" required value={f.plan} onChange={(e) => set("plan", e.target.value)} /></div>
          <div className="field"><label htmlFor="cycle">Billing cycle</label><select id="cycle" value={f.cycle} onChange={(e) => set("cycle", e.target.value)}>{CYCLES.map((c) => <option key={c}>{c}</option>)}</select></div></div>
        <div className="row"><div className="field"><label htmlFor="amt">Price per cycle (₹, before GST)</label><input id="amt" type="number" min={0} step="0.01" required value={f.amount} onChange={(e) => set("amount", e.target.value)} /></div>
          <div className="field"><label htmlFor="exp">Expires on</label><input id="exp" type="date" required value={f.expiresOn} onChange={(e) => set("expiresOn", e.target.value)} /></div></div>
        <div className="row"><div className="field"><label htmlFor="grace">Grace days after expiry</label><input id="grace" type="number" min={0} max={90} value={f.graceDays} onChange={(e) => set("graceDays", e.target.value)} /></div>
          <div className="field" style={{ display: "flex", gap: 10, alignItems: "center", paddingTop: 20 }}><Switch checked={f.enforce} onChange={(v) => set("enforce", v)} label="Block automatically after grace days" /><span>Block automatically after the grace days <span className="muted small">(off = only flag it)</span></span></div></div>
        <div className="field"><label htmlFor="notes">Notes</label><input id="notes" value={f.notes} onChange={(e) => set("notes", e.target.value)} /></div>
        <button className="primary">Save</button>
      </form>
    </section>
  );
}

function RenewForm({ s, onRenew }: { s: Subscription | null; onRenew: (v: unknown) => Promise<boolean> }) {
  const [f, setF] = useState({ cycle: "", amount: "", paidNow: true, method: "Bank transfer", reference: "" });
  if (!s) return <section className="card"><h2>Renew</h2><p className="muted">Set the plan, price and expiry first.</p></section>;
  return (
    <section className="card">
      <h2>Record a renewal</h2>
      <p className="muted small">Creates the invoice for the next period and moves the expiry date. A subscription still running renews from its current expiry; a lapsed one from today.</p>
      <form onSubmit={async (e) => { e.preventDefault(); await onRenew({ ...(f.cycle ? { cycle: f.cycle } : {}), ...(f.amount ? { amount: Number(f.amount) } : {}), paidNow: f.paidNow, ...(f.paidNow ? { method: f.method, reference: f.reference } : {}) }); }}>
        <div className="row"><div className="field"><label htmlFor="rc">Cycle</label><select id="rc" value={f.cycle} onChange={(e) => setF({ ...f, cycle: e.target.value })}><option value="">Same ({s.cycle})</option>{CYCLES.map((c) => <option key={c}>{c}</option>)}</select></div>
          <div className="field"><label htmlFor="ra">Amount (₹, before GST)</label><input id="ra" type="number" min={0} step="0.01" placeholder={String(s.amount)} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></div></div>
        <div className="field" style={{ display: "flex", gap: 10, alignItems: "center" }}><Switch checked={f.paidNow} onChange={(v) => setF({ ...f, paidNow: v })} label="Already paid" /><span>Payment already received</span></div>
        {f.paidNow && <div className="row"><div className="field"><label htmlFor="rm">Method</label><select id="rm" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select></div>
          <div className="field"><label htmlFor="rr">Reference / UTR</label><input id="rr" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></div></div>}
        <button className="primary">{f.paidNow ? "Renew and record payment" : "Renew and create invoice"}</button>
      </form>
    </section>
  );
}

function InvoiceTable({ d, onPay }: { d: HospitalDetail; onPay: (v: unknown) => Promise<boolean> }) {
  const [open, setOpen] = useState<number | null>(null);
  const [f, setF] = useState({ amount: "", method: "Bank transfer", reference: "" });
  if (d.invoices.length === 0) return <p className="muted">No invoices yet.</p>;
  const tone = { Paid: "ok", Pending: "warn", Overdue: "bad" } as const;
  return (
    <div className="table-wrap"><table>
      <thead><tr><th>Invoice</th><th>Period</th><th>Due</th><th className="r">Total</th><th className="r">Paid</th><th>Status</th><th /></tr></thead>
      <tbody>
        {d.invoices.map((i) => (
          <Fragment key={i.id}>
            <tr><td>{i.billNumber}<div className="muted small">{i.notes}</div></td><td>{i.period}</td><td className="nowrap">{i.dueDate}</td><td className="r">{inr(i.total)}</td><td className="r">{inr(i.paid)}</td><td><Badge tone={tone[i.status]}>{i.status}</Badge></td>
              <td>{i.status !== "Paid" && <button className="ghost" onClick={() => { setOpen(open === i.id ? null : i.id); setF({ ...f, amount: String(i.balance) }); }}>Record payment</button>}</td></tr>
            {open === i.id && (
              <tr><td colSpan={7}>
                <form className="row" onSubmit={async (e) => { e.preventDefault(); if (await onPay({ billId: i.id, amount: Number(f.amount), method: f.method, reference: f.reference })) setOpen(null); }}>
                  <div className="field"><label htmlFor={`pa${i.id}`}>Amount (balance {inr(i.balance)})</label><input id={`pa${i.id}`} type="number" step="0.01" min={0.01} max={i.balance} required value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></div>
                  <div className="field"><label htmlFor={`pm${i.id}`}>Method</label><select id={`pm${i.id}`} value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select></div>
                  <div className="field"><label htmlFor={`pr${i.id}`}>Reference / UTR</label><input id={`pr${i.id}`} value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></div>
                  <button className="primary">Save payment</button>
                </form>
              </td></tr>
            )}
          </Fragment>
        ))}
      </tbody>
    </table></div>
  );
}

function NewInvoice({ onAdd }: { onAdd: (v: unknown) => Promise<boolean> }) {
  const [show, setShow] = useState(false);
  const [f, setF] = useState({ period: "", amount: "", dueDate: "", notes: "" });
  if (!show) return <p style={{ marginTop: 12 }}><button onClick={() => setShow(true)}>New invoice…</button></p>;
  return (
    <form style={{ marginTop: 14 }} className="row" onSubmit={async (e) => { e.preventDefault(); if (await onAdd({ ...f, amount: Number(f.amount) })) { setShow(false); setF({ period: "", amount: "", dueDate: "", notes: "" }); } }}>
      <div className="field"><label htmlFor="ip">Period / description</label><input id="ip" required value={f.period} onChange={(e) => setF({ ...f, period: e.target.value })} /></div>
      <div className="field"><label htmlFor="ia">Amount (₹, before GST)</label><input id="ia" type="number" min={1} step="0.01" required value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></div>
      <div className="field"><label htmlFor="id">Due date</label><input id="id" type="date" required value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} /></div>
      <button className="primary">Create invoice</button><button type="button" onClick={() => setShow(false)}>Cancel</button>
    </form>
  );
}

function AiTab({ d }: { d: HospitalDetail }) {
  const cur = d.ai.current;
  const max = Math.max(1, ...d.ai.trend.map((t) => t.costInr));
  return (
    <>
      <div className="grid g4" style={{ marginBottom: 16 }}>
        <Stat label="Tokens this month" value={tokens(cur?.tokens ?? 0)} /><Stat label="Cost this month" value={inr(cur?.costInr ?? 0)} /><Stat label="AI calls" value={num(cur?.calls ?? 0)} />
      </div>
      <div className="grid g2">
        <section className="card"><h2>By feature · this month</h2>
          <div className="table-wrap"><table><thead><tr><th>Feature</th><th className="r">Calls</th><th className="r">Tokens</th><th className="r">Cost</th><th className="r">Budget</th></tr></thead><tbody>
            {(cur?.lines ?? []).map((l) => <tr key={l.key}><td>{l.label}{l.capped && <> <Badge tone="bad">budget used up</Badge></>}</td><td className="r">{num(l.calls)}</td><td className="r">{tokens(l.tokens)}</td><td className="r">{inr(l.costInr)}</td><td className="r">{l.budgetInr ? inr(l.budgetInr) : "—"}</td></tr>)}
          </tbody></table></div></section>
        <section className="card"><h2>Cost, last 6 months</h2>
          <div className="trend">{d.ai.trend.map((t) => <div key={t.month} title={`${tokens(t.tokens)} tokens`}><i style={{ height: `${Math.max(2, (t.costInr / max) * 90)}px` }} />{inr(t.costInr)}<br />{monthLabel(t.month)}</div>)}</div></section>
      </div>
    </>
  );
}
