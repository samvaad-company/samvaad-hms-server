"use client";

/**
 * The sheets of an OT file on screen. Every box saves itself when it is left (a tick saves at once), so several people
 * can fill different parts of the same file. Under each box: who saved it and when, or where the system took it from.
 */
import { createContext, useContext, useId, useRef, useState, type ReactNode } from "react";
import { Plus, Trash2, RotateCcw } from "lucide-react";
import { api } from "@/lib/api/client";
import { useMutation } from "@/lib/api/hooks";
import { useAuth } from "@/lib/auth-context";
import { Modal } from "@/components/shared/Modal";
import { FormInput } from "@/components/shared/FormRow";
import { DialogButtons, ErrorNote, Pill, attempt, outlineBtn, stampShort } from "@/components/mrd/shared";
import { inputCls } from "@/components/ipd/nurse/shared";
import {
  CHART_EVENTS, CHART_MAX_COLUMNS, CHART_ROWS, CHECKLIST_SECTIONS, OT_SIGNOFFS, SHEET_GROUPS, checkOf, fieldKey, sheetLocked, valueOf,
  type OtChartColumn, type OtCheckItem, type OtCheckValue, type OtField, type OtFileDTO, type OtSheetId, type OtStage, type OtValue,
} from "@/types/ot-sheets";

// ── Saving ───────────────────────────────────────────────────────────────────

interface SheetCtx {
  file: OtFileDTO;
  canFill: boolean;
  save: (entries: Record<string, OtValue | null>) => Promise<boolean>;
}
const Ctx = createContext<SheetCtx | null>(null);
const useSheet = () => useContext(Ctx)!;

/** Saves go out one after another, so a quick run of ticks can't overtake itself. */
export function SheetProvider({ file, canFill, children }: { file: OtFileDTO; canFill: boolean; children: ReactNode }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const save: SheetCtx["save"] = (entries) => {
    setBusy((n) => n + 1);
    const next = queue.current.then(async () => {
      try {
        await api.patch(`/ot/files/${file.id}`, { entries });
        setError("");
        return true;
      } catch (e) {
        setError((e as Error).message);
        return false;
      } finally {
        setBusy((n) => n - 1);
      }
    });
    queue.current = next;
    return next;
  };
  return (
    <Ctx.Provider value={{ file, canFill, save }}>
      {error && <div className="px-5 pt-3"><ErrorNote message={`Not saved: ${error}`} /></div>}
      {children}
      <p role="status" className="px-5 pb-3 text-right text-[11px] text-[color:var(--ink-soft)]">{busy > 0 ? "Saving…" : canFill ? "Changes save by themselves." : "You can view these sheets but not fill them."}</p>
    </Ctx.Provider>
  );
}

/** "Rekha Menon · 7 Dec, 09:12", or where the system took it from, with a way back to the automatic value. */
function Who({ k, locked }: { k: string; locked: boolean }) {
  const { file, canFill, save } = useSheet();
  const entry = file.entries[k];
  const auto = file.auto[k];
  if (entry) {
    return (
      <span className="flex items-center gap-1 text-[11px] text-[color:var(--ink-soft)]">
        {entry.auto ? `Automatic: ${entry.by}` : `${entry.by} · ${stampShort(entry.at)}`}
        {!entry.auto && auto && canFill && !locked && (
          <button type="button" onClick={() => void save({ [k]: null })} title="Go back to what the records say" aria-label="Go back to the automatic value" className="cursor-pointer text-[color:var(--brand)]"><RotateCcw size={11} /></button>
        )}
      </span>
    );
  }
  return auto ? <span className="text-[11px] text-[#0a5fc4]">Filled automatically · {auto.source}</span> : null;
}

// ── Boxes ────────────────────────────────────────────────────────────────────

/** A text-like box that holds what is being typed until it is left, then saves it. */
function TextBox({ k, type = "text", rows, disabled, label }: { k: string; type?: string; rows?: number; disabled: boolean; label: string }) {
  const { file, save } = useSheet();
  const [draft, setDraft] = useState<string | null>(null);
  const saved = String(valueOf(file, k) ?? "");
  const commit = async () => {
    if (draft === null) return;
    if (draft.trim() === saved) return setDraft(null);
    if (await save({ [k]: draft })) setDraft((d) => (d === draft ? null : d));
  };
  const common = { "aria-label": label, value: draft ?? saved, disabled, onBlur: () => void commit() };
  return rows
    ? <textarea {...common} rows={rows} onChange={(e) => setDraft(e.target.value)} className={`${inputCls} h-auto py-2 leading-[20px] disabled:opacity-70`} />
    : <input {...common} type={type} onChange={(e) => setDraft(e.target.value)} className={`${inputCls} disabled:opacity-70`} />;
}

const chipCls = (on: boolean) => `h-[28px] rounded-full border px-3 text-[12px] cursor-pointer transition-colors disabled:cursor-not-allowed ${on ? "border-[color:var(--brand)] bg-[color:var(--brand)] text-white" : "border-[color:var(--line)] bg-[color:var(--surface)] text-[color:var(--ink)] hover:bg-[color:var(--subtle)]"}`;

function Box({ sheet, field, locked }: { sheet: OtSheetId; field: OtField; locked: boolean }) {
  const { file, canFill, save } = useSheet();
  const k = fieldKey(sheet, field.id);
  const value = valueOf(file, k);
  const disabled = !canFill || locked;
  const label = `${field.label}${field.unit ? ` (${field.unit})` : ""}`;
  if (field.type === "chart") return <div className="col-span-full"><ChartBox k={k} disabled={disabled} /><Who k={k} locked={locked} /></div>;
  let input: ReactNode;
  if (field.type === "tick") {
    input = (
      <label className="flex h-[32px] cursor-pointer items-center gap-2 text-[13px] text-[color:var(--ink)]">
        <input type="checkbox" checked={value === true} disabled={disabled} onChange={(e) => void save({ [k]: e.target.checked })} className="h-4 w-4 accent-[color:var(--brand)]" /> {field.label}
      </label>
    );
  } else if (field.type === "choice" || field.type === "multi") {
    const chosen = field.type === "multi" ? ((value as string[] | undefined) ?? []) : value ? [value as string] : [];
    input = (
      <div role="group" aria-label={label} className="flex flex-wrap gap-[6px]">
        {field.options!.map((o) => {
          const on = chosen.includes(o);
          return (
            <button key={o} type="button" aria-pressed={on} disabled={disabled} className={chipCls(on)}
              onClick={() => void save({ [k]: field.type === "multi" ? (on ? chosen.filter((c) => c !== o) : [...chosen, o]) : on ? "" : o })}>{o}</button>
          );
        })}
      </div>
    );
  } else {
    input = <TextBox k={k} label={label} disabled={disabled} type={field.type === "date" ? "date" : field.type === "time" ? "time" : "text"} rows={field.type === "textarea" ? 3 : undefined} />;
  }
  return (
    <div className={`flex min-w-0 flex-col gap-1 ${field.wide ? "col-span-full" : ""}`}>
      {field.type !== "tick" && <span className="text-[12px] font-medium text-[color:var(--ink)]">{label}</span>}
      {input}
      <Who k={k} locked={locked} />
    </div>
  );
}

function ChartBox({ k, disabled }: { k: string; disabled: boolean }) {
  const { file, save } = useSheet();
  const saved = (valueOf(file, k) as OtChartColumn[] | undefined) ?? [];
  const [draft, setDraft] = useState<OtChartColumn[] | null>(null);
  const cols = draft ?? saved;
  const id = useId();
  const commit = async (next: OtChartColumn[]) => {
    setDraft(next);
    if (await save({ [k]: next })) setDraft((d) => (d === next ? null : d));
  };
  const set = (i: number, row: string, v: string) => cols.map((c, j) => (j === i ? { ...c, [row]: v } : c));
  const nowClock = () => new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return (
    <div>
      <div className="overflow-x-auto rounded-[8px] border border-[color:var(--line)]">
        <table className="border-collapse text-[12px]">
          <tbody>
            {CHART_ROWS.map((r) => (
              <tr key={r.id} className="border-t border-[color:var(--line)] first:border-t-0">
                <th scope="row" className="sticky left-0 z-10 min-w-[140px] bg-[color:var(--subtle)] px-2 py-1 text-left font-medium">{r.label}</th>
                {cols.map((c, i) => (
                  <td key={i} className="border-l border-[color:var(--line)] p-[2px]">
                    {r.id === "event" ? (
                      <select aria-label={`${r.label}, column ${i + 1}`} value={c.event ?? ""} disabled={disabled} onChange={(e) => void commit(set(i, "event", e.target.value))} className="h-[28px] w-[76px] bg-transparent text-[12px]">
                        {CHART_EVENTS.map((e) => <option key={e} value={e}>{e || "—"}</option>)}
                      </select>
                    ) : (
                      <input aria-label={`${r.label}, column ${i + 1}`} id={`${id}-${r.id}-${i}`} type={r.id === "time" ? "time" : "text"} value={c[r.id] ?? ""} disabled={disabled} maxLength={40}
                        onChange={(e) => setDraft(set(i, r.id, e.target.value))} onBlur={() => { if (draft) void commit(draft); }}
                        className="h-[28px] w-[76px] bg-transparent px-1 text-[12px] focus:bg-[color:var(--brand-soft)] focus:outline-none" />
                    )}
                  </td>
                ))}
                {r.id === "time" && !disabled && (
                  <td rowSpan={CHART_ROWS.length} className="border-l border-[color:var(--line)] px-2 align-top">
                    <button type="button" disabled={cols.length >= CHART_MAX_COLUMNS} onClick={() => void commit([...cols, { time: nowClock() }])} className={`${outlineBtn} mt-1`}><Plus size={13} /> Add time</button>
                    {cols.length > 0 && <button type="button" onClick={() => void commit(cols.slice(0, -1))} className="mt-2 flex cursor-pointer items-center gap-1 text-[12px] text-[#c8001a]"><Trash2 size={12} /> Remove last</button>}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {cols.length === 0 && <p className="mt-1 text-[12px] text-[color:var(--ink-soft)]">No readings yet. Add a time column for each reading; mark incision and closure under Event.</p>}
    </div>
  );
}

// ── Signatures ───────────────────────────────────────────────────────────────

export function SignBar({ sheet }: { sheet: OtSheetId }) {
  const { file, canFill } = useSheet();
  const { user } = useAuth();
  const { run, loading, error, reset } = useMutation();
  const [reopening, setReopening] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const isDoctor = user?.role === "Doctor" || user?.role === "Super Admin";
  const defs = OT_SIGNOFFS.filter((s) => s.sheet === sheet);
  const close = () => { setReopening(null); setReason(""); reset(); };

  return (
    <section className="rounded-[10px] border border-[color:var(--line)]">
      <h3 className="border-b border-[color:var(--line)] bg-[color:var(--subtle)] px-4 py-2 text-[13px] font-semibold">{sheet === "checklist" ? "Final sign-off" : "Signature"}</h3>
      {defs.map((d) => {
        const s = file.signoffs[d.id];
        return (
          <div key={d.id} className="flex flex-wrap items-center gap-3 border-t border-[color:var(--line)] px-4 py-2 first:border-t-0">
            <span className="w-[140px] text-[13px] text-[color:var(--ink)]">{d.label}</span>
            {s ? <span className="flex-1 text-[13px]"><Pill tone="green">✓ Signed</Pill> <span className="ml-2">{s.by} · {stampShort(s.at)}</span></span>
              : <span className="flex-1 text-[12px] text-[color:var(--ink-soft)]">{d.doctorOnly && !isDoctor ? "A doctor signs this" : "Not signed"}</span>}
            {canFill && !s && (!d.doctorOnly || isDoctor) && <button type="button" disabled={loading} onClick={() => void attempt(run(() => api.post(`/ot/files/${file.id}/sign`, { signoff: d.id })))} className={outlineBtn}>Sign as {d.label}</button>}
            {canFill && s && (s.by === user?.name || user?.role === "Super Admin") && <button type="button" onClick={() => setReopening(d.id)} className="cursor-pointer text-[12px] text-[#c8001a] hover:underline">Reopen</button>}
          </div>
        );
      })}
      <div className="px-4 pb-2"><ErrorNote message={reopening ? null : error?.message} /></div>
      {sheetLocked(file.signoffs, sheet) && <p className="px-4 pb-3 text-[12px] text-[color:var(--ink-soft)]">This sheet is closed. Reopen a signature to change it.</p>}
      {reopening && (
        <Modal open onClose={close} width={440} title="Take back the signature" subtitle="The sheet opens for changes again. The reason is kept in the audit log."
          footer={<DialogButtons onCancel={close} label="Reopen" danger loading={loading} disabled={reason.trim().length < 3}
            onConfirm={async () => { if (await attempt(run(() => api.post(`/ot/files/${file.id}/reopen`, { signoff: reopening, reason })))) close(); }} />}>
          <FormInput value={reason} onChange={setReason} placeholder="Why is it being reopened?" maxLength={300} />
          <div className="mt-3"><ErrorNote message={error?.message} /></div>
        </Modal>
      )}
    </section>
  );
}

// ── The checklist ────────────────────────────────────────────────────────────

function CheckRow({ item, locked }: { item: OtCheckItem; locked: boolean }) {
  const { file, canFill, save } = useSheet();
  const k = fieldKey("checklist", item.id);
  const value = checkOf(file, item.id);
  const disabled = !canFill || locked;
  const [remarks, setRemarks] = useState<string | null>(null);
  const put = (next: OtCheckValue) => save({ [k]: next });
  // A remark the system wrote explains its own tick; it doesn't stay on a person's.
  const own = file.entries[k] ? value.remarks ?? "" : "";
  const hint = !value.done && !value.na ? file.hints[k] : undefined;
  return (
    <div className="flex flex-wrap items-start gap-x-3 gap-y-1 border-t border-[color:var(--line)] px-4 py-2 first:border-t-0">
      <input type="checkbox" aria-label={item.label} checked={value.done} disabled={disabled} onChange={(e) => void put({ done: e.target.checked, remarks: own })} className="mt-[3px] h-4 w-4 shrink-0 accent-[color:var(--brand)]" />
      <div className="min-w-[220px] flex-1">
        <p className={`text-[13px] ${value.na ? "text-[color:var(--ink-soft)]" : "text-[color:var(--ink)]"}`}>{item.label}</p>
        {!file.entries[k] && file.auto[k] && <p className="text-[11px] text-[#0a5fc4]">Automatic: {value.remarks}</p>}
        {file.entries[k] && <Who k={k} locked={locked} />}
        {hint && <p className="text-[11px] text-[#8a5300]">{hint}</p>}
      </div>
      <button type="button" aria-pressed={!!value.na} disabled={disabled} onClick={() => void put({ done: false, na: !value.na, remarks: own })} className={chipCls(!!value.na)} title="Not applicable to this case">N/A</button>
      {/* The width is on a wrapper: inputCls is full-width, which would otherwise push the box to a row of its own. */}
      <div className="w-[240px] max-sm:w-full">
        <input aria-label={`Remarks: ${item.label}`} placeholder="Remarks" value={remarks ?? own} disabled={disabled} maxLength={200} onChange={(e) => setRemarks(e.target.value)}
          onBlur={async () => {
            if (remarks === null) return;
            if (remarks.trim() === own) return setRemarks(null);
            if (await put({ done: value.done, na: value.na, remarks })) setRemarks(null);
          }}
          className={`${inputCls} disabled:opacity-70`} />
      </div>
    </div>
  );
}

export function ChecklistSheet({ stage }: { stage: OtStage }) {
  const { file } = useSheet();
  const locked = sheetLocked(file.signoffs, "checklist");
  return (
    <div className="flex flex-col gap-4">
      {CHECKLIST_SECTIONS.filter((s) => s.stage === stage).map((s) => {
        const done = s.items.filter((i) => { const c = checkOf(file, i.id); return c.done || c.na; }).length;
        return (
          <section key={s.id} className="rounded-[10px] border border-[color:var(--line)]">
            <header className="flex items-center justify-between gap-3 border-b border-[color:var(--line)] bg-[color:var(--subtle)] px-4 py-2">
              <h3 className="text-[13px] font-semibold">{s.number}. {s.title}</h3>
              <Pill tone={done === s.items.length ? "green" : "grey"}>{done} / {s.items.length}</Pill>
            </header>
            {s.items.map((i) => <CheckRow key={i.id} item={i} locked={locked} />)}
            {s.extra && (
              <div className="grid grid-cols-2 gap-3 border-t border-[color:var(--line)] bg-[color:var(--faint)] px-4 py-3 md:grid-cols-4">
                {s.extra.map((f) => <Box key={f.id} sheet="checklist" field={f} locked={locked} />)}
              </div>
            )}
          </section>
        );
      })}
      {stage === "after" ? <SignBar sheet="checklist" /> : <p className="text-[12px] text-[color:var(--ink-soft)]">The OT nurse, anaesthetist, surgeon and OT in-charge sign the checklist under After surgery.</p>}
    </div>
  );
}

// ── Pre-op assessment, anaesthesia record, operative notes ───────────────────

export function FieldSheet({ sheet }: { sheet: "preop" | "anaesthesia" | "opnote" }) {
  const { file } = useSheet();
  const locked = sheetLocked(file.signoffs, sheet);
  return (
    <div className="flex flex-col gap-4">
      {SHEET_GROUPS[sheet]!.map((g) => (
        <section key={g.id} className="rounded-[10px] border border-[color:var(--line)]">
          <h3 className="border-b border-[color:var(--line)] bg-[color:var(--subtle)] px-4 py-2 text-[13px] font-semibold">{g.title}</h3>
          <div className="grid grid-cols-1 gap-3 px-4 py-3 sm:grid-cols-2 lg:grid-cols-4">
            {g.fields.map((f) => <Box key={f.id} sheet={sheet} field={f} locked={locked} />)}
          </div>
        </section>
      ))}
      <SignBar sheet={sheet} />
    </div>
  );
}
