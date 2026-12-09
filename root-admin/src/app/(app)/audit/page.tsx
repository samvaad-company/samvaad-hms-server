"use client";
import Link from "next/link";
import { useState } from "react";
import { get } from "@/lib/api";
import type { AuditRow } from "@/lib/types";
import { Notice, useLoad } from "@/components/ui";
import { when } from "@/lib/format";

interface Page { page: number; pageSize: number; total: number; rows: AuditRow[] }

export default function AuditPage() {
  const [page, setPage] = useState(1);
  const { data, error } = useLoad(() => get<Page>(`/audit?page=${page}&pageSize=30`), [page]);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  return (
    <>
      <h1>Audit log</h1>
      <p className="sub">Every change made from this panel, newest first. The same entries also appear in each hospital’s own trail.</p>
      <Notice error={error} />
      <section className="card"><div className="table-wrap"><table>
        <thead><tr><th>When</th><th>Who</th><th>What</th><th>Hospital</th><th>Details</th></tr></thead>
        <tbody>
          {(data?.rows ?? []).map((r) => (
            <tr key={r.id}><td className="nowrap">{when(r.at)}</td><td>{r.who}</td><td>{r.entity} · <b>{r.action}</b></td><td>{r.hospitalId ? <Link href={`/hospitals/${r.hospitalId}`}>#{r.hospitalId}</Link> : "—"}</td>
              <td className="small muted" style={{ maxWidth: 420, wordBreak: "break-word" }}>{Object.keys(r.meta).length ? JSON.stringify(r.meta) : ""}</td></tr>
          ))}
          {data && data.rows.length === 0 && <tr><td colSpan={5} className="muted">Nothing recorded yet.</td></tr>}
        </tbody>
      </table></div>
      <div className="row" style={{ marginTop: 10, alignItems: "center" }}><button disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><span className="muted" style={{ flex: "0 0 auto" }}>Page {page} of {pages}</span><button disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button></div></section>
    </>
  );
}
