"use client";

/**
 * Dictating into a prescription: Start, speak, Stop. The words come back as text the doctor can correct and then put into the
 * complaint, the diagnosis or the advice. Nothing is filled in until the doctor chooses where it goes.
 */
import { useEffect, useRef, useState } from "react";
import { Loader2, Mic, Sparkles, Square } from "lucide-react";
import { toWavChunks } from "@/lib/audio";

export type ScribeTarget = "complaint" | "diagnosis" | "advice";
const TARGETS: [ScribeTarget, string][] = [["complaint", "Add to complaint notes"], ["diagnosis", "Add to diagnosis"], ["advice", "Add to advice"]];

export function PrescriptionScribe({ onInsert }: { onInsert: (target: ScribeTarget, text: string) => void }) {
  const [state, setState] = useState<"idle" | "recording" | "working">("idle");
  const [text, setText] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);
  const alive = useRef(true);

  const release = () => recorder.current?.stream.getTracks().forEach((t) => t.stop());
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; release(); };
  }, []);

  async function start() {
    setError(""); setMessage("");
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(media);
      const parts: Blob[] = [];
      rec.ondataavailable = (e) => { if (e.data.size > 0) parts.push(e.data); };
      rec.onstop = () => { release(); if (alive.current) void transcribe(new Blob(parts, { type: "audio/webm" })); };
      recorder.current = rec;
      rec.start();
      setState("recording");
    } catch {
      setError("Microphone access was blocked. Allow the microphone for this site and try again.");
    }
  }

  async function transcribe(blob: Blob) {
    setState("working");
    try {
      const { chunks, raw } = await toWavChunks(blob);
      const form = new FormData();
      chunks.forEach((c, i) => form.append("audio", c, raw ? "dictation.webm" : `part-${i + 1}.wav`));
      form.append("language", "unknown");
      const res = await fetch("/api/scribe/transcribe", { method: "POST", body: form, credentials: "same-origin" });
      if (!res.ok) throw new Error("transcribe");
      const { data } = (await res.json()) as { data: { transcript: string; mock?: boolean; reason?: string; detail?: string } };
      if (data.reason === "api-error") setError(data.detail ?? "The recording couldn't be processed. Please try again.");
      else if (!data.transcript?.trim()) setError("No speech was heard. Please try again.");
      else {
        setText((t) => [t.trim(), data.transcript.trim()].filter(Boolean).join(" "));
        if (data.mock) setMessage("Demo mode: this is sample text, not what you said. Set up the AI key to transcribe.");
      }
    } catch {
      setError("Couldn't transcribe the recording. Please try again.");
    } finally {
      setState("idle");
    }
  }

  return (
    <div className="rounded-[12px] border border-[color:var(--line)] bg-[color:var(--surface)] p-5">
      <div className="flex flex-wrap items-center gap-3">
        <span className="inline-flex items-center gap-2 text-[14px] font-semibold text-[color:var(--ink)]"><Sparkles size={16} className="text-[color:var(--brand)]" /> KAYA AI Scribe</span>
        <span className="text-[12px] text-[color:var(--ink-soft)]">Speak in any Indian language, check the text, then choose where it goes.</span>
        {state === "recording" ? (
          <button type="button" onClick={() => { setState("working"); recorder.current?.stop(); }} className="ml-auto inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#ff0004] px-4 py-2 text-[13px] text-white"><Square size={13} /> Stop</button>
        ) : (
          <button type="button" onClick={() => void start()} disabled={state === "working"} className="ml-auto inline-flex cursor-pointer items-center gap-2 rounded-full bg-[color:var(--brand)] px-4 py-2 text-[13px] text-white disabled:opacity-50">
            {state === "working" ? <><Loader2 size={14} className="animate-spin" /> Transcribing…</> : <><Mic size={14} /> Start scribing</>}
          </button>
        )}
      </div>
      {state === "recording" && <p role="status" className="mt-2 flex items-center gap-2 text-[12px] text-[#c8001a]"><span className="h-2 w-2 animate-pulse rounded-full bg-[#ff0004]" /> Listening…</p>}
      {error && <p role="alert" className="mt-2 rounded-[8px] bg-[#ffe9e9] px-3 py-2 text-[12px] text-[#c8001a]">{error}</p>}
      {message && <p className="mt-2 rounded-[8px] bg-[#fff2d6] px-3 py-2 text-[12px] text-[#8a5300]">{message}</p>}
      {text && (
        <div className="mt-3 flex flex-col gap-2">
          <textarea aria-label="Dictated text" rows={4} value={text} onChange={(e) => setText(e.target.value)} className="w-full rounded-[8px] border border-[color:var(--line)] bg-[color:var(--subtle)] px-3 py-2 text-[13px] text-[color:var(--ink)] focus:border-[color:var(--brand)] focus:outline-none" />
          <div className="flex flex-wrap gap-2">
            {TARGETS.map(([target, label]) => (
              <button key={target} type="button" onClick={() => { onInsert(target, text.trim()); setMessage(`${label.replace("Add", "Added")}.`); }} className="cursor-pointer rounded-full border border-[color:var(--brand)] px-3 py-[6px] text-[12px] text-[color:var(--brand)] hover:bg-[color:var(--brand-soft)]">{label}</button>
            ))}
            <button type="button" onClick={() => { setText(""); setMessage(""); }} className="ml-auto cursor-pointer text-[12px] text-[color:var(--ink-soft)] hover:underline">Clear</button>
          </div>
        </div>
      )}
    </div>
  );
}
