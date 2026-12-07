"use client";

/** On a form's page: how many signatures and stamps are placed, who placed each and when, and the button that opens the placing screen. */
import { useState } from "react";
import { Stamp } from "lucide-react";
import { SignStudio, type FormPictures } from "@/components/signing/SignStudio";
import { MARK_LABELS, type AutoKind, type FormSigningDTO } from "@/types/signing";

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });

export function SigningCard({ signing, title, buildPdf, formPictures, onSaved }: {
  signing: FormSigningDTO;
  title: string;
  buildPdf: (takenOver: AutoKind[]) => Promise<Blob>;
  formPictures?: FormPictures;
  onSaved: () => void;
}) {
  const [open, setOpen] = useState(false);
  if (!signing.canSign && signing.marks.length === 0) return null;
  const names = new Map(signing.images.map((i) => [i.id, i.name]));
  return (
    <section className="rounded-[12px] border border-[color:var(--line)] bg-[color:var(--surface)] px-4 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-[220px] flex-1 basis-[220px]">
          <h3 className="text-[13px] font-semibold text-[color:var(--ink)]">Signatures and stamps</h3>
          <p className="text-[12px] text-[color:var(--ink-soft)]">
            {signing.marks.length === 0
              ? "Drag the doctor's signature, the patient's signature and the hospital stamp to their places on the form."
              : `${signing.marks.length} placed on this form. Print and Download include them.`}
          </p>
        </div>
        {signing.canSign && (
          <button type="button" onClick={() => setOpen(true)} className="inline-flex h-[34px] cursor-pointer items-center gap-2 rounded-full bg-[color:var(--brand)] px-4 text-[13px] text-white hover:bg-[color:var(--brand-hover)]">
            <Stamp size={14} /> {signing.marks.length ? "Move or add" : "Sign and stamp"}
          </button>
        )}
      </div>
      {signing.marks.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer text-[12px] text-[color:var(--ink-soft)]">Who placed what</summary>
          <ul className="mt-1 flex flex-col gap-[2px] text-[12px] text-[color:var(--ink-soft)]">
            {signing.marks.map((m) => (
              <li key={m.id}>
                {MARK_LABELS[m.kind]} ({m.label || names.get(m.imageId ?? "") || "—"}), page {m.page + 1}: placed by {m.placedBy}, {when(m.placedAt)}
                {m.movedBy && m.movedAt ? `; moved by ${m.movedBy}, ${when(m.movedAt)}` : ""}
              </li>
            ))}
          </ul>
        </details>
      )}
      {open && <SignStudio signing={signing} title={title} buildPdf={buildPdf} formPictures={formPictures} onClose={() => setOpen(false)} onSaved={onSaved} />}
    </section>
  );
}
