"use client";

/** Nurse tasks: what doctors have asked nurses to do, and the fixed checklist every nurse does each day. */
import { useState } from "react";
import { Check, Plus, Trash2, X } from "lucide-react";
import { tw } from "@/lib/design-system";
import { api } from "@/lib/api/client";
import { useItem, useMutation } from "@/lib/api/hooks";
import { formatShortDay, todayIso } from "@/lib/dates";
import type { DailyBoardDTO, NurseTaskDTO, NurseTaskPageDTO } from "@/types/nurse-tasks";

const field = "rounded-[8px] border border-[color:var(--line)] bg-[color:var(--subtle)] px-3 py-2 text-[13px] text-[color:var(--ink)] focus:border-[color:var(--brand)] focus:outline-none";
const solid = "inline-flex h-[36px] cursor-pointer items-center gap-2 rounded-full bg-[color:var(--brand)] px-5 text-[13px] font-medium text-white hover:bg-[color:var(--brand-hover)] disabled:cursor-default disabled:opacity-50";
const card = `${tw.surface.card} ${tw.radius.card} p-4`;
const muted = "text-[12px] text-[color:var(--ink-soft)]";

function Problem({ error }: { error: Error | null | undefined }) {
  return error ? <p role="alert" className="rounded-[8px] bg-[#ffe9e9] px-3 py-2 text-[12px] text-[#c8001a]">{error.message}</p> : null;
}

function AssignForm({ page, onSaved }: { page: NurseTaskPageDTO; onSaved: () => void }) {
  const empty = { title: "", details: "", patientName: "", priority: "Normal", dueOn: todayIso() };
  const [form, setForm] = useState(empty);
  const [chosen, setChosen] = useState<number[]>([]);
  const { run, loading, error } = useMutation();
  const set = (k: keyof typeof empty, v: string) => setForm((f) => ({ ...f, [k]: v }));
  async function save() {
    try { await run(() => api.post("/nurse-tasks", { ...form, nurseIds: chosen })); } catch { return; }
    setForm(empty);
    setChosen([]);
    onSaved();
  }
  return (
    <div className={`${card} flex flex-col gap-3`}>
      <h2 className="text-[14px] font-semibold text-[color:var(--ink)]">Give nurses a task</h2>
      <div className="grid gap-3 sm:grid-cols-4">
        <input aria-label="Task" placeholder="What has to be done?" maxLength={160} value={form.title} onChange={(e) => set("title", e.target.value)} className={`${field} sm:col-span-2`} />
        <input aria-label="Patient" placeholder="Patient / bed (optional)" maxLength={120} value={form.patientName} onChange={(e) => set("patientName", e.target.value)} className={field} />
        <div className="flex gap-2">
          <input aria-label="Due on" type="date" min={todayIso()} value={form.dueOn} onChange={(e) => set("dueOn", e.target.value)} className={`${field} min-w-0 flex-1`} />
          <select aria-label="Priority" value={form.priority} onChange={(e) => set("priority", e.target.value)} className={field}><option>Normal</option><option>Urgent</option></select>
        </div>
        <textarea aria-label="Details" placeholder="Details (optional)" rows={2} maxLength={1000} value={form.details} onChange={(e) => set("details", e.target.value)} className={`${field} sm:col-span-4`} />
      </div>
      <fieldset className="flex flex-wrap gap-2">
        <legend className={`${muted} mb-1`}>Nurses *</legend>
        {page.nurses.length === 0 && <span className={muted}>No nurse has a login yet. Add one under Roles &amp; access.</span>}
        {page.nurses.map((n) => {
          const on = chosen.includes(n.userId);
          return (
            <button key={n.userId} type="button" aria-pressed={on} onClick={() => setChosen((c) => (on ? c.filter((x) => x !== n.userId) : [...c, n.userId]))}
              className={`cursor-pointer rounded-full border px-3 py-[5px] text-[12px] ${on ? "border-[color:var(--brand)] bg-[color:var(--brand)] text-white" : "border-[color:var(--line)] text-[color:var(--ink)]"}`}>{n.name}</button>
          );
        })}
      </fieldset>
      <Problem error={error} />
      <button type="button" className={`${solid} self-end`} disabled={loading || form.title.trim().length < 3 || chosen.length === 0} onClick={() => void save()}><Plus size={14} /> Assign task</button>
    </div>
  );
}

function Assigned() {
  const { item, loading, reload } = useItem<NurseTaskPageDTO>("/nurse-tasks");
  const { run, error } = useMutation();
  if (!item) return <p className={muted}>{loading ? "Loading…" : "Nurse tasks are for doctors, nurses and the hospital admin."}</p>;
  const act = async (fn: () => Promise<unknown>) => { try { await run(fn); } catch { /* shown below */ } reload(); };
  const remove = (t: NurseTaskDTO) => { if (window.confirm(`Remove the task "${t.title}"?`)) void act(() => api.del(`/nurse-tasks/${t.id}`)); };
  return (
    <div className="flex flex-col gap-3">
      {item.canAssign && <AssignForm page={item} onSaved={reload} />}
      <Problem error={error} />
      <div className={card}>
        {item.tasks.length === 0 ? <p className={`${muted} py-6 text-center`}>No tasks from doctors yet.</p> : item.tasks.map((t) => (
          <div key={t.id} className="flex flex-wrap items-center gap-3 border-b border-[color:var(--subtle-2)] py-3 last:border-0">
            <div className="min-w-[220px] flex-1">
              <p className={`text-[13px] font-medium text-[color:var(--ink)] ${t.done ? "line-through opacity-60" : ""}`}>
                {t.priority === "Urgent" && <span className="mr-2 rounded-full bg-[#d60022] px-2 py-[1px] text-[11px] text-white">Urgent</span>}{t.title}
              </p>
              {t.details && <p className={muted}>{t.details}</p>}
              <p className={muted}>{[t.patientName, `By ${t.assignedBy}`, `For ${t.nurses.map((n) => n.name).join(", ")}`].filter(Boolean).join(" · ")}</p>
            </div>
            <span className={`text-[12px] ${!t.done && t.dueOn < todayIso() ? "font-semibold text-[#d60022]" : "text-[color:var(--ink-soft)]"}`}>Due {formatShortDay(t.dueOn)}</span>
            <span className={`rounded-full px-3 py-[3px] text-[12px] ${t.done ? "bg-[#e6f7ee] text-[#0b7a47]" : "bg-[#fff2d6] text-[#8a5300]"}`}>{t.done ? `Done by ${t.doneBy}` : "Pending"}</span>
            {t.canComplete && (
              <button type="button" onClick={() => void act(() => api.patch(`/nurse-tasks/${t.id}`, { done: !t.done }))} className="cursor-pointer rounded-full border border-[color:var(--brand)] px-3 py-[4px] text-[12px] text-[color:var(--brand)]">{t.done ? "Undo" : "Mark done"}</button>
            )}
            {t.canRemove && <button type="button" aria-label={`Remove ${t.title}`} onClick={() => remove(t)} className="cursor-pointer text-[color:var(--ink-soft)] hover:text-[#d60022]"><Trash2 size={14} /></button>}
          </div>
        ))}
      </div>
    </div>
  );
}

function Daily() {
  const [date, setDate] = useState(todayIso());
  const { item, loading, reload } = useItem<DailyBoardDTO>(`/nurse-tasks/daily?date=${date}`);
  const { run, loading: saving, error } = useMutation();
  const [title, setTitle] = useState("");
  if (!item) return <p className={muted}>{loading ? "Loading…" : "The daily checklist is for doctors, nurses and the hospital admin."}</p>;
  const act = async (fn: () => Promise<unknown>) => { try { await run(fn); } catch { /* shown below */ } reload(); };
  // The signed-in nurse's own row comes first.
  const nurses = [...item.nurses].sort((a, b) => Number(b.userId === item.tickAs) - Number(a.userId === item.tickAs));
  const isToday = item.date === item.today;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2" aria-label="Last 7 days">
        {item.history.map((h) => {
          const all = h.expected > 0 && h.done >= h.expected;
          return (
            <button key={h.date} type="button" onClick={() => setDate(h.date)} aria-pressed={h.date === item.date}
              className={`flex cursor-pointer flex-col items-center rounded-[10px] border px-3 py-2 ${h.date === item.date ? "border-[color:var(--brand)] bg-[color:var(--brand-soft)]" : "border-[color:var(--line)] bg-[color:var(--surface)]"}`}>
              <span className="text-[11px] text-[color:var(--ink-soft)]">{formatShortDay(h.date)}</span>
              <span className={`text-[13px] font-semibold ${h.expected === 0 ? "text-[color:var(--ink-soft)]" : all ? "text-[#0b7a47]" : "text-[#b3001b]"}`}>{h.expected === 0 ? "–" : `${h.done}/${h.expected}`}</span>
            </button>
          );
        })}
        <input aria-label="Choose a date" type="date" max={item.today} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className={`${field} ml-auto`} />
      </div>

      {item.canManageItems && (
        <div className={`${card} flex flex-col gap-2`}>
          <h2 className="text-[14px] font-semibold text-[color:var(--ink)]">Fixed daily tasks <span className={muted}>· every nurse does these each day</span></h2>
          <div className="flex flex-wrap gap-2">
            {item.items.map((i) => (
              <span key={i.id} className="inline-flex items-center gap-1 rounded-full bg-[color:var(--subtle)] px-3 py-[4px] text-[12px] text-[color:var(--ink)]">
                {i.title}
                {isToday && <button type="button" aria-label={`Remove ${i.title}`} onClick={() => { if (window.confirm(`Stop asking for "${i.title}" from today? Earlier days keep it.`)) void act(() => api.del(`/nurse-tasks/daily/items/${i.id}`)); }} className="cursor-pointer hover:text-[#d60022]"><X size={12} /></button>}
              </span>
            ))}
          </div>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (title.trim().length < 3) return; void act(() => api.post("/nurse-tasks/daily/items", { title })); setTitle(""); }}>
            <input aria-label="New daily task" placeholder="e.g. Check the crash cart" maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} className={`${field} flex-1`} />
            <button type="submit" className={solid} disabled={saving || title.trim().length < 3}><Plus size={14} /> Add</button>
          </form>
        </div>
      )}
      <Problem error={error} />

      <div className={`${card} overflow-x-auto`}>
        {item.items.length === 0 ? <p className={`${muted} py-6 text-center`}>No daily tasks {isToday ? "have been set yet." : "were set for this day."}</p>
          : nurses.length === 0 ? <p className={`${muted} py-6 text-center`}>No nurse has a login yet.</p> : (
          <table className="w-full border-collapse text-[13px] text-[color:var(--ink)]">
            <thead>
              <tr className="border-b border-[color:var(--line)] text-left">
                <th className="py-2 pr-3 font-medium">Daily task</th>
                {nurses.map((n) => (
                  <th key={n.userId} className="min-w-[110px] px-2 py-2 text-center font-medium">
                    {n.name}{n.userId === item.tickAs ? " (you)" : ""}
                    <span className={`block text-[11px] font-normal ${item.items.every((i) => n.ticks[i.id]) ? "text-[#0b7a47]" : "text-[#b3001b]"}`}>{item.items.filter((i) => n.ticks[i.id]).length}/{item.items.length} done</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {item.items.map((i) => (
                <tr key={i.id} className="border-b border-[color:var(--subtle-2)] last:border-0">
                  <td className="py-2 pr-3">{i.title}</td>
                  {nurses.map((n) => {
                    const at = n.ticks[i.id];
                    return (
                      <td key={n.userId} className="px-2 py-2 text-center">
                        {n.userId === item.tickAs ? (
                          <label className="inline-flex cursor-pointer flex-col items-center">
                            <input type="checkbox" aria-label={i.title} className="h-[18px] w-[18px]" disabled={saving} checked={Boolean(at)} onChange={(e) => void act(() => api.post("/nurse-tasks/daily", { itemId: i.id, done: e.target.checked }))} />
                            {at && <span className="text-[11px] text-[color:var(--ink-soft)]">{at}</span>}
                          </label>
                        ) : at ? (
                          <span className="inline-flex flex-col items-center text-[#0b7a47]"><Check size={16} aria-label="Done" /><span className="text-[11px]">{at}</span></span>
                        ) : (
                          <span className={isToday ? "text-[color:var(--ink-soft)]" : "text-[#b3001b]"}>{isToday ? "Pending" : "Not done"}</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

const TABS = [["daily", "Daily checklist"], ["assigned", "Assigned by doctors"]] as const;

export default function NurseTasksPage() {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("daily");
  return (
    <>
      <div className={`${tw.gutterX} pt-4 pb-3`}>
        <h1 className="text-[24px] font-medium leading-[28px] text-[color:var(--ink)]">Nurse tasks</h1>
        <p className="text-[13px] font-light text-[color:var(--ink-soft)]">The fixed checklist every nurse does each day, and the tasks doctors give.</p>
        <div className="mt-3 flex gap-2">
          {TABS.map(([id, label]) => (
            <button key={id} type="button" onClick={() => setTab(id)} aria-pressed={tab === id}
              className={`cursor-pointer rounded-full border px-4 py-[7px] text-[13px] ${tab === id ? "border-[color:var(--brand)] bg-[color:var(--brand)] text-white" : "border-[color:var(--line)] text-[color:var(--ink-soft)]"}`}>{label}</button>
          ))}
        </div>
      </div>
      <div className={`${tw.gutterX} mb-[30px]`}>{tab === "daily" ? <Daily /> : <Assigned />}</div>
    </>
  );
}
