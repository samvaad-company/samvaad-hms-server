"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Eraser, FilePlus2, Keyboard, Loader2, PenLine, Redo2, Trash2, Undo2 } from "lucide-react";
import { tw } from "@/lib/design-system";
import { api } from "@/lib/api/client";
import { useList, useMutation } from "@/lib/api/hooks";
import { useAuth } from "@/lib/auth-context";
import { useBreadcrumb } from "@/lib/breadcrumb-context";
import type { DoctorDTO, PatientDTO, PrescriptionDTO } from "@/types/api";
import { useHospital } from "@/components/shared/DocumentLetterhead";
import { TodayPatientPicker } from "@/components/prescriptions/TodayPatientPicker";
import { HandwritingSheet, ScaledSheet, type Paper, type SheetInfo } from "@/components/prescriptions/HandwritingSheet";
import { InkCanvas, inkPng, type Stroke } from "@/components/prescriptions/InkCanvas";

const MAX_PAGES = 4;
const COLORS = [["Black", "#111111"], ["Blue", "#12358f"], ["Red", "#b3001b"]] as const;
const SIZES = [["Fine", 1.6], ["Medium", 2.4], ["Thick", 3.6]] as const;
const field = "h-[38px] w-full rounded-[8px] border border-[color:var(--line)] bg-[color:var(--subtle)] px-3 text-[13px] text-[color:var(--ink)] focus:outline-none focus:border-[color:var(--brand)]";

const tool = (on: boolean) => `inline-flex h-[40px] shrink-0 cursor-pointer items-center gap-2 rounded-[8px] border px-3 text-[13px] disabled:cursor-default disabled:opacity-40 ${on ? "border-[color:var(--brand)] bg-[color:var(--brand-soft)] text-[color:var(--ink)]" : "border-[color:var(--line)] bg-[color:var(--surface)] text-[color:var(--ink)]"}`;

export default function WritingPadPage() {
  const router = useRouter();
  useBreadcrumb("/prescriptions", "Prescriptions", "Writing pad");
  const { user, can } = useAuth();
  const isDoctorUser = user?.doctorId != null;
  const hospital = useHospital();
  const { run, loading, error } = useMutation();
  const { items: patients } = useList<PatientDTO>("/patients", { all: true });
  const { items: doctors } = useList<DoctorDTO>("/doctors", { all: true });

  const [patientId, setPatientId] = useState("");
  const [doctorId, setDoctorId] = useState("");
  useEffect(() => { if (user?.doctorId != null) setDoctorId(String(user.doctorId)); }, [user?.doctorId]);
  const [diagnosis, setDiagnosis] = useState("");
  const [paper, setPaper] = useState<Paper>("letterhead");
  const [open, setOpen] = useState(false);

  const [pages, setPages] = useState<Stroke[][]>([[]]);
  const [undone, setUndone] = useState<Stroke[][]>([[]]);
  const [page, setPage] = useState(0);
  const [color, setColor] = useState<string>(COLORS[1][1]);
  const [size, setSize] = useState<number>(SIZES[1][1]);
  const [erase, setErase] = useState(false);
  const [fingerWrites, setFingerWrites] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);

  const patient = patients.find((p) => String(p.id) === patientId);
  const doctor = doctors.find((d) => String(d.id) === doctorId);
  const written = pages.some((p) => p.some((s) => !s.erase));
  const saved = useRef(false);

  // Handwriting is not kept anywhere until it is saved, so leaving the page asks first.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (written && !saved.current) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [written]);

  const setAt = (list: Stroke[][], i: number, value: Stroke[]) => list.map((p, n) => (n === i ? value : p));
  const addStroke = (s: Stroke) => { setPages((all) => setAt(all, page, [...all[page], s])); setUndone((all) => setAt(all, page, [])); };
  function undo() {
    const last = pages[page].at(-1);
    if (!last) return;
    setPages(setAt(pages, page, pages[page].slice(0, -1)));
    setUndone(setAt(undone, page, [...undone[page], last]));
  }
  function redo() {
    const back = undone[page].at(-1);
    if (!back) return;
    setUndone(setAt(undone, page, undone[page].slice(0, -1)));
    setPages(setAt(pages, page, [...pages[page], back]));
  }
  function clearPage() {
    if (!window.confirm("Clear everything written on this page?")) return;
    setPages(setAt(pages, page, []));
    setUndone(setAt(undone, page, []));
  }
  function addPage() {
    setPages([...pages, []]);
    setUndone([...undone, []]);
    setPage(pages.length);
    scroller.current?.scrollTo(0, 0);
  }
  function changePatient(id: string) {
    // Writing meant for one patient must never be saved against another.
    if (written && id !== patientId) {
      if (!window.confirm("Changing the patient clears what you have written. Continue?")) return false;
      setPages([[]]); setUndone([[]]); setPage(0);
    }
    setPatientId(id);
    return true;
  }

  async function save() {
    let created: PrescriptionDTO | undefined;
    try {
      created = await run(() => api.post<PrescriptionDTO>("/prescriptions/handwritten", {
        patientId: Number(patientId),
        doctorId: Number(doctorId),
        diagnosis: diagnosis.trim(),
        paper,
        pages: pages.filter((p) => p.some((s) => !s.erase)).map(inkPng),
      }));
    } catch { return; } // the message is shown on the pad
    saved.current = true;
    router.push(created?.id ? `/prescriptions/${created.id}` : "/prescriptions");
  }

  const now = new Date();
  const info: SheetInfo = {
    patientName: patient?.name ?? "",
    patientAge: patient?.age ?? "",
    gender: patient?.gender,
    uhid: patient?.patientId,
    allergies: patient?.allergies?.join(", "),
    doctorName: doctor?.name ?? "",
    doctorLine: doctor?.specialty,
    dateText: `${String(now.getDate()).padStart(2, "0")}/${String(now.getMonth() + 1).padStart(2, "0")}/${now.getFullYear()}`,
  };

  if (!can("prescriptions", "write")) {
    return <p className={`${tw.gutterX} pt-10 text-[14px] text-[color:var(--ink-soft)]`}>You don&apos;t have permission to write prescriptions.</p>;
  }

  return (
    <>
      <div className={`${tw.gutterX} pt-4 pb-3 flex items-end justify-between gap-4 flex-wrap`}>
        <div className="flex flex-col gap-[2px]">
          <h1 className="text-[24px] font-medium text-[color:var(--ink)] leading-[28px]">Writing pad</h1>
          <p className="text-[13px] font-light text-[color:var(--ink-soft)]">Write the prescription by hand with a tablet pen on a blank page.</p>
        </div>
        <Link href="/prescriptions/new" onClick={(e) => { if (written && !window.confirm("Leave the writing pad? What you have written will be lost.")) e.preventDefault(); }}
          className="inline-flex h-[36px] items-center gap-2 rounded-full border border-[color:var(--line)] bg-[color:var(--surface)] px-4 text-[13px] text-[color:var(--ink)] hover:bg-[color:var(--subtle)]">
          <Keyboard size={14} /> Use the typed form
        </Link>
      </div>

      <div className={`${tw.gutterX} mb-[30px] flex flex-col gap-4`}>
        <div className={`${tw.surface.card} ${tw.radius.card} p-5`}>
          <h3 className="text-[13px] font-medium text-[color:var(--ink)] mb-3">Patient & Doctor</h3>
          <TodayPatientPicker patientId={patientId} patients={patients} canPickAny={user?.role === "Super Admin"} isDoctor={isDoctorUser}
            onSelect={(id, docId) => { if (changePatient(id) && docId && !isDoctorUser) setDoctorId(String(docId)); }} />
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="text-[12px] text-[color:var(--ink-soft)]">Doctor *
              <select value={doctorId} disabled={isDoctorUser} onChange={(e) => setDoctorId(e.target.value)} className={`${field} mt-1`}>
                <option value="">Choose a doctor…</option>
                {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </label>
            <label className="text-[12px] text-[color:var(--ink-soft)]">Diagnosis (optional, typed)
              <input value={diagnosis} maxLength={240} onChange={(e) => setDiagnosis(e.target.value)} placeholder="Helps find it later" className={`${field} mt-1`} />
            </label>
            <label className="text-[12px] text-[color:var(--ink-soft)]">Paper
              <select value={paper} onChange={(e) => setPaper(e.target.value as Paper)} className={`${field} mt-1`}>
                <option value="letterhead">Blank page with letterhead</option>
                <option value="plain">Plain page (for pre-printed letterhead)</option>
              </select>
            </label>
          </div>
          <div className="mt-4 flex items-center gap-3 flex-wrap">
            <button onClick={() => setOpen(true)} disabled={!patient || !doctor}
              className="inline-flex h-[40px] cursor-pointer items-center gap-2 rounded-full bg-[color:var(--brand)] px-6 text-[13px] font-medium text-white hover:bg-[color:var(--brand-hover)] disabled:cursor-default disabled:opacity-50">
              <PenLine size={15} /> {written ? "Continue writing" : "Start writing"}
            </button>
            {(!patient || !doctor) && <span className="text-[12px] text-[#ff9000]">Choose the patient and doctor first.</span>}
          </div>
        </div>
      </div>

      {open && patient && doctor && (
        <div role="dialog" aria-modal="true" aria-label="Prescription writing pad" className="fixed inset-0 z-[200] flex flex-col bg-[color:var(--subtle)]">
          <div className="flex flex-wrap items-center gap-2 border-b border-[color:var(--line)] bg-[color:var(--surface)] px-3 py-2">
            <button onClick={() => setOpen(false)} aria-label="Close the writing pad" className={tool(false)}><ArrowLeft size={16} /></button>
            {COLORS.map(([name, value]) => (
              <button key={value} onClick={() => { setColor(value); setErase(false); }} aria-label={`${name} ink`} aria-pressed={!erase && color === value} className={tool(!erase && color === value)}>
                <span className="block h-4 w-4 rounded-full" style={{ background: value }} />
              </button>
            ))}
            <select aria-label="Pen thickness" value={size} onChange={(e) => setSize(Number(e.target.value))} className={`${tool(false)} pr-2`}>
              {SIZES.map(([name, value]) => <option key={value} value={value}>{name}</option>)}
            </select>
            <button onClick={() => setErase(!erase)} aria-pressed={erase} className={tool(erase)}><Eraser size={16} /> Eraser</button>
            <button onClick={undo} disabled={!pages[page].length} aria-label="Undo" className={tool(false)}><Undo2 size={16} /></button>
            <button onClick={redo} disabled={!undone[page].length} aria-label="Redo" className={tool(false)}><Redo2 size={16} /></button>
            <button onClick={clearPage} disabled={!pages[page].length} aria-label="Clear page" className={tool(false)}><Trash2 size={16} /></button>
            <button onClick={() => setFingerWrites(!fingerWrites)} aria-pressed={fingerWrites} className={tool(fingerWrites)}>Write with finger</button>
            {pages.map((_, i) => <button key={i} onClick={() => setPage(i)} aria-pressed={page === i} className={tool(page === i)}>Page {i + 1}</button>)}
            <button onClick={addPage} disabled={pages.length >= MAX_PAGES} className={tool(false)}><FilePlus2 size={16} /> Add page</button>
            <button onClick={() => void save()} disabled={!written || loading} className="ml-auto inline-flex h-[40px] shrink-0 cursor-pointer items-center gap-2 rounded-full bg-[color:var(--brand)] px-5 text-[13px] font-medium text-white disabled:cursor-default disabled:opacity-50">
              {loading && <Loader2 size={14} className="animate-spin" />} {loading ? "Saving…" : "Save prescription"}
            </button>
          </div>
          {error && <div className="bg-[#ffe9e9] px-4 py-2 text-[13px] text-[#ff0004]">{error.message}</div>}
          <div ref={scroller} className="flex-1 overflow-y-auto p-3">
            <ScaledSheet>
              <HandwritingSheet hospital={hospital} info={info} paper={paper} page={page + 1} pages={pages.length}>
                <InkCanvas key={page} strokes={pages[page]} onStroke={addStroke} color={color} size={size} erase={erase} fingerWrites={fingerWrites} scroller={scroller} />
              </HandwritingSheet>
            </ScaledSheet>
          </div>
        </div>
      )}
    </>
  );
}
