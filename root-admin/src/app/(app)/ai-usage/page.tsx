"use client";
import Link from "next/link";
import { Fragment, useState } from "react";
import { get } from "@/lib/api";
import type { AiReport } from "@/lib/types";
import { Badge, Notice, Stat, useLoad } from "@/components/ui";
import { inr, monthLabel, num, tokens } from "@/lib/format";

export default function AiUsagePage() {
  const [month, setMonth] = useState("");
  const { data, error } = useLoad(() => get<AiReport>(`/ai-usage${month ? `?month=${month}` : ""}`), [month]);
  const [open, setOpen] = useState<number | null>(null);
  const max = Math.max(1, ...(data?.hospitals ?? []).map((h) => h.costInr));
  return (
    <>
      <h1>AI usage</h1>
      <p className="sub">Tokens and rupee cost hospital by hospital (KAYA chat, scribe, prescription review, WhatsApp bot, report reading), priced at each hospital’s own Gemini rates.</p>
      <Notice error={error} />
      <div className="field" style={{ maxWidth: 220 }}><label htmlFor="m">Month</label>
        <select id="m" value={data?.month ?? month} onChange={(e) => setMonth(e.target.value)}>{(data?.months ?? [month]).map((m) => <option key={m} value={m}>{m ? monthLabel(m) : "This month"}</option>)}</select></div>
      {data && (
        <>
          <div className="grid g4" style={{ marginBottom: 16 }}>
            <Stat label="Total cost" value={inr(data.totals.costInr)} /><Stat label="Total tokens" value={tokens(data.totals.tokens)} /><Stat label="AI calls" value={num(data.totals.calls)} /><Stat label="Hospitals using AI" value={`${data.totals.hospitalsUsingAi} of ${data.hospitals.length}`} />
          </div>
          <section className="card"><div className="table-wrap"><table>
            <thead><tr><th>Hospital</th><th className="r">Calls</th><th className="r">Tokens</th><th className="r">Cost</th><th style={{ width: "22%" }} /><th /></tr></thead>
            <tbody>
              {data.hospitals.map((h) => (
                <Fragment key={h.hospitalId}>
                  <tr><td><Link href={`/hospitals/${h.hospitalId}`}>{h.hospitalName}</Link>{h.status !== "Active" && <> <Badge tone="gray">{h.status}</Badge></>}{h.lines.some((l) => l.capped) && <> <Badge tone="bad">budget used up</Badge></>}</td>
                    <td className="r">{num(h.calls)}</td><td className="r">{tokens(h.tokens)}</td><td className="r"><b>{inr(h.costInr)}</b></td>
                    <td><div className="bar"><i style={{ width: `${(h.costInr / max) * 100}%` }} /></div></td>
                    <td><button className="ghost" onClick={() => setOpen(open === h.hospitalId ? null : h.hospitalId)}>{open === h.hospitalId ? "Hide" : "By feature"}</button></td></tr>
                  {open === h.hospitalId && <tr><td colSpan={6}><table><thead><tr><th>Feature</th><th className="r">Calls</th><th className="r">Tokens</th><th className="r">Cost</th><th className="r">Monthly budget</th></tr></thead><tbody>
                    {h.lines.map((l) => <tr key={l.key}><td>{l.label}</td><td className="r">{num(l.calls)}</td><td className="r">{tokens(l.tokens)}</td><td className="r">{inr(l.costInr)}</td><td className="r">{l.budgetInr ? inr(l.budgetInr) : "no cap"}</td></tr>)}
                  </tbody></table></td></tr>}
                </Fragment>
              ))}
            </tbody>
          </table></div></section>
        </>
      )}
    </>
  );
}
