"use client";

/** Picking the medicines to go home with: from this patient's prescriptions, or from the medicine list. Each becomes one line. */
import { useState } from "react";
import { Plus } from "lucide-react";
import { api } from "@/lib/api/client";
import { useList } from "@/lib/api/hooks";
import { useMedicineMatches } from "@/lib/api/useMedicineSearch";
import { PATTERN_PRESETS, TIMINGS, toPattern } from "@/lib/prescriptions/remarks";
import type { PrescriptionDTO, PrescriptionItemDTO } from "@/types/api";

const field = "rounded-[8px] border border-[color:var(--line)] bg-[color:var(--surface)] px-3 py-2 text-[13px] text-[color:var(--ink)] focus:outline-none focus:border-[color:var(--brand)]";
const small = "inline-flex cursor-pointer items-center gap-1 rounded-full border border-[color:var(--line)] bg-[color:var(--surface)] px-3 py-[5px] text-[12px] text-[color:var(--ink)] hover:bg-[color:var(--subtle)] disabled:cursor-default disabled:opacity-50";
const empty = { medicine: "", dosage: "", frequency: "1-0-1", timing: "", duration: "5 days", instructions: "" };

type Med = typeof empty;
const lineOf = (m: Med) =>
  [m.medicine, m.dosage, m.frequency, m.timing, m.duration, m.instructions].map((x) => x.trim()).filter(Boolean).join(" - ");
const fromItem = (i: PrescriptionItemDTO): Med => ({
  medicine: i.medicineName, dosage: i.dosage ?? "", frequency: toPattern(i.frequency), timing: i.timing ?? "",
  duration: i.duration ?? "", instructions: i.instructions ?? "",
});

export interface PrescribedAdvice { advice: string; diet: string; followUp: string }

export function DischargeMedicines({ patientId, current, onAdd, onAdvice }: {
  patientId: number | null;
  /** The treatment text as it stands, so a medicine already in it is not added twice. */
  current: string;
  onAdd: (lines: string[]) => void;
  onAdvice: (advice: PrescribedAdvice) => void;
}) {
  const { items: prescriptions, loading } = useList<PrescriptionDTO>(patientId ? "/prescriptions" : null, { all: true, patient_id: patientId ?? 0 });
  const sorted = [...prescriptions].sort((a, b) => b.id - a.id);
  const [rx, setRx] = useState<PrescriptionDTO | null>(null);
  const [chosen, setChosen] = useState<number[]>([]);
  const [problem, setProblem] = useState("");
  const [med, setMed] = useState<Med>(empty);
  const [picked, setPicked] = useState(false);
  const lookup = useMedicineMatches(picked ? [] : [med.medicine]);
  const options = picked ? [] : lookup.matches(med.medicine);
  const have = new Set(current.split("\n").map((l) => l.trim().toLowerCase()));
  const added = (m: Med) => have.has(lineOf(m).toLowerCase());

  async function open(id: string) {
    setRx(null);
    setChosen([]);
    setProblem("");
    if (!id) return;
    try {
      const d = await api.get<PrescriptionDTO>(`/prescriptions/${id}`);
      setRx(d);
      setChosen(d.items.filter((i) => !added(fromItem(i))).map((i) => i.id));
    } catch (e) { setProblem((e as Error).message || "That prescription could not be opened."); }
  }

  const advice: PrescribedAdvice = {
    advice: [rx?.consultation?.advice?.exercise, rx?.consultation?.advice?.other, rx?.consultation?.remarks].map((x) => x?.trim()).filter(Boolean).join("\n"),
    diet: rx?.consultation?.advice?.diet?.trim() ?? "",
    followUp: rx?.consultation?.followUp?.trim() ?? "",
  };
  const toAdd = rx?.items.filter((i) => chosen.includes(i.id) && !added(fromItem(i))) ?? [];

  const addOne = () => {
    if (!med.medicine.trim()) return;
    if (!added(med)) onAdd([lineOf(med)]);
    setMed(empty);
    setPicked(false);
  };

  return (
    <div className="mb-3 flex flex-col gap-3 rounded-[10px] border border-[color:var(--line)] bg-[color:var(--subtle)] p-3">
      <label className="text-[12px] text-[color:var(--ink-soft)]">Fetch from the patient&apos;s prescriptions
        <select className={`${field} mt-1 block w-full`} value={rx?.id ?? ""} onChange={(e) => void open(e.target.value)} disabled={sorted.length === 0}>
          <option value="">{loading ? "Loading…" : sorted.length ? "Choose a prescription" : "No prescriptions on record"}</option>
          {sorted.map((p) => <option key={p.id} value={p.id}>{[p.rxNumber, p.date, p.doctor, p.diagnosis].filter(Boolean).join(" · ")}</option>)}
        </select>
      </label>
      {problem && <p className="text-[12px] text-[#ff0004]">{problem}</p>}
      {rx && (
        <div className="flex flex-col gap-1">
          {rx.handwritten && <p className="text-[12px] text-[color:var(--ink-soft)]">This prescription is handwritten. <a className="text-[color:var(--brand)] underline" href={`/prescriptions/${rx.id}`} target="_blank" rel="noreferrer">Read it</a> and add its medicines below.</p>}
          {rx.items.map((i) => (
            <label key={i.id} className="flex items-start gap-2 text-[13px] text-[color:var(--ink)]">
              <input type="checkbox" className="mt-[3px]" disabled={added(fromItem(i))} checked={added(fromItem(i)) || chosen.includes(i.id)}
                onChange={(e) => setChosen((c) => (e.target.checked ? [...c, i.id] : c.filter((x) => x !== i.id)))} />
              <span>{lineOf(fromItem(i))}{added(fromItem(i)) && <em className="text-[color:var(--ink-soft)]"> (added)</em>}</span>
            </label>
          ))}
          <div className="mt-1 flex flex-wrap gap-2">
            {rx.items.length > 0 && <button type="button" className={small} disabled={toAdd.length === 0} onClick={() => onAdd(toAdd.map((i) => lineOf(fromItem(i))))}><Plus size={13} /> Add selected medicines</button>}
            {(advice.advice || advice.diet || advice.followUp) && <button type="button" className={small} onClick={() => onAdvice(advice)}><Plus size={13} /> Add its advice</button>}
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <span className="text-[12px] text-[color:var(--ink-soft)]">Add a medicine</span>
        <input aria-label="Medicine name" placeholder="Search the medicine list…" className={field} value={med.medicine}
          onChange={(e) => { setPicked(false); setMed({ ...med, medicine: e.target.value }); }} />
        {options.length > 0 && (
          <ul className="max-h-[200px] overflow-auto rounded-[8px] border border-[color:var(--line)] bg-[color:var(--surface)]">
            {options.map((m) => (
              <li key={m.id}>
                <button type="button" className="block w-full cursor-pointer px-3 py-2 text-left text-[13px] text-[color:var(--ink)] hover:bg-[color:var(--subtle)]"
                  onClick={() => { setPicked(true); setMed({ ...med, medicine: m.name, dosage: m.defaultDosage || "", frequency: toPattern(m.defaultFrequency) || med.frequency, duration: m.defaultDuration || med.duration }); }}>
                  {m.name}{m.generic ? <span className="text-[color:var(--ink-soft)]"> · {m.generic}</span> : null}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="grid gap-2 sm:grid-cols-4">
          <input aria-label="Dose" placeholder="Dose (1 tablet)" className={field} value={med.dosage} onChange={(e) => setMed({ ...med, dosage: e.target.value })} />
          <input aria-label="Frequency" placeholder="1-0-1 or SOS" list="discharge-frequency" className={field} value={med.frequency} onChange={(e) => setMed({ ...med, frequency: e.target.value })} />
          <datalist id="discharge-frequency">{PATTERN_PRESETS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}<option value="SOS">only when needed</option></datalist>
          <select aria-label="Timing" className={field} value={med.timing} onChange={(e) => setMed({ ...med, timing: e.target.value })}>
            {TIMINGS.map((t) => <option key={t} value={t}>{t || "Any time"}</option>)}
          </select>
          <input aria-label="Duration" placeholder="5 days" className={field} value={med.duration} onChange={(e) => setMed({ ...med, duration: e.target.value })} />
        </div>
        <div className="flex flex-wrap gap-2">
          <input aria-label="Instructions" placeholder="Instructions (optional)" className={`${field} min-w-[200px] flex-1`} value={med.instructions} onChange={(e) => setMed({ ...med, instructions: e.target.value })} />
          <button type="button" className={small} disabled={!med.medicine.trim()} onClick={addOne}><Plus size={13} /> Add medicine</button>
        </div>
      </div>
    </div>
  );
}
