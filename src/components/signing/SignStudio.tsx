"use client";

/**
 * The full-screen page for putting signatures and stamps on a form: the filled form's pages, with a tray of signatures to drag (or tap)
 * onto them. A placed one can be moved, resized, copied, pasted, repeated on every page and removed. Works with mouse, finger and pen.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ClipboardPaste, Copy, CopyPlus, Eraser, Minus, PenLine, Plus, Trash2, Upload, X } from "lucide-react";
import { api } from "@/lib/api/client";
import { DrawModal } from "@/components/preauth/PatientSignatureCard";
import { SignatureUploadModal } from "@/components/preauth/SignatureUploadModal";
import { drawPage, loadPdf, type LoadedPdf } from "@/lib/signing/pdf-pages";
import { LABEL_ROOM, LABEL_SIZE } from "@/lib/signing/apply";
import { MARK_LABELS, MAX_MARKS, type AutoKind, type FormSigningDTO, type LibraryItem, type MarkKind, type MarkPlace, type NewImageInput, type SavedAssetKind, type SigningImage, type SigningMark, type SigningMarkInput } from "@/types/signing";

type Draft = SigningMarkInput & Partial<Pick<SigningMark, "placedBy" | "placedAt" | "movedBy" | "movedAt">>;

/** Something in the tray: a picture (or, for an empty box, none) and how to bring it onto the form. */
interface Source {
  key: string;
  kind: MarkKind;
  name: string;
  image: string | null;
  label: string;
  imageId?: string;
  from?: { assetId: number } | { auto: AutoKind } | { kind: "patient" | "extra" };
}

export interface FormPictures {
  /** Pictures the pre-auth form already carries, and where the insurer's form prints them by itself. */
  onForm: Partial<Record<AutoKind, { image: string; name: string }>>;
  fixed: () => Promise<Partial<Record<AutoKind, MarkPlace[]>>>;
}

const AUTO_TO_KIND: Record<AutoKind, MarkKind> = { doctorSignature: "doctor_signature", doctorStamp: "doctor_stamp", hospitalStamp: "hospital_stamp", patientSignature: "patient" };
const CHECKER = "repeating-conic-gradient(#e6e6e6 0% 25%, #fff 0% 50%) 50% / 12px 12px";
const newId = () => `n-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const when = (iso?: string) => (iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }) : "");

const btn = "inline-flex h-[34px] shrink-0 cursor-pointer items-center justify-center gap-1 rounded-full border border-[color:var(--line)] px-3 text-[12px] text-[color:var(--ink)] hover:bg-[color:var(--subtle)] disabled:cursor-not-allowed disabled:opacity-50";

function imageSize(src: string): Promise<number> {
  return new Promise((done) => { const i = new Image(); i.onload = () => done(i.width / Math.max(1, i.height)); i.onerror = () => done(3); i.src = src; });
}

export function SignStudio({ signing, title, buildPdf, formPictures, onClose, onSaved }: {
  signing: FormSigningDTO;
  title: string;
  /** The filled form without anything placed by hand; for a pre-auth, without the pictures that are being placed by hand. */
  buildPdf: (takenOver: AutoKind[]) => Promise<Blob>;
  formPictures?: FormPictures;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [marks, setMarks] = useState<Draft[]>(signing.marks);
  const [images, setImages] = useState<SigningImage[]>(signing.images);
  const [added, setAdded] = useState<Record<string, NewImageInput>>({});
  const [takenOver, setTakenOver] = useState<AutoKind[]>(signing.takenOver);
  /** Patient signatures to delete from the form when saved. */
  const [dropped, setDropped] = useState<string[]>([]);
  const [library, setLibrary] = useState<LibraryItem[]>(signing.library);
  const [selected, setSelected] = useState<string | null>(null);
  const [clipboard, setClipboard] = useState<Draft | null>(null);
  const [doctorId, setDoctorId] = useState<number | null>(signing.doctorId ?? signing.library.find((l) => l.doctorId)?.doctorId ?? null);
  const [extraName, setExtraName] = useState("");
  const [pdf, setPdf] = useState<LoadedPdf | null>(null);
  const [zoom, setZoom] = useState(1);
  const [fit, setFit] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [ghost, setGhost] = useState<{ x: number; y: number; src: Source } | null>(null);
  /** What the drawing or upload box is open for: a picture to save for later (done), or one to place on this form now (forNew). */
  const [capture, setCapture] = useState<{ how: "draw" | "upload"; title: string; isStamp?: boolean; done?: (url: string) => Promise<void>; forNew?: "patient" | "extra" } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);
  const build = useRef(buildPdf);
  useEffect(() => { build.current = buildPdf; }, [buildPdf]);

  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const bytes = new Uint8Array(await (await build.current(takenOver)).arrayBuffer());
        const loaded = await loadPdf(bytes);
        if (!dead) setPdf(loaded);
      } catch (e) { if (!dead) setError(e instanceof Error ? e.message : "Couldn't open the form."); }
    })();
    return () => { dead = true; };
  }, [takenOver]);

  const ready = !!pdf;
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => setFit(Math.min(900, el.clientWidth - 24));
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [ready]);
  const width = Math.round(fit * zoom);

  useEffect(() => { const was = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = was; }; }, []);

  const change = useCallback((fn: (m: Draft[]) => Draft[]) => { setMarks(fn); setDirty(true); setError(""); }, []);

  /** The page most of which is on screen, and the middle of the part that is visible. */
  const visible = () => {
    const view = scroller.current!.getBoundingClientRect();
    let best = { page: 0, shown: -1, x: 0.5, y: 0.5 };
    pageRefs.current.forEach((el, page) => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      const top = Math.max(r.top, view.top), bottom = Math.min(r.bottom, view.bottom), left = Math.max(r.left, view.left), right = Math.min(r.right, view.right);
      const shown = Math.max(0, bottom - top);
      if (shown > best.shown) best = { page, shown, x: ((left + right) / 2 - r.left) / r.width, y: ((top + bottom) / 2 - r.top) / r.height };
    });
    return best;
  };

  /** The page under a point on screen (the nearest one, if between pages) and the point as fractions of it. */
  const pageAt = (clientX: number, clientY: number) => {
    let best: { page: number; gap: number; rect: DOMRect } | null = null;
    pageRefs.current.forEach((el, page) => {
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const gap = clientY < rect.top ? rect.top - clientY : clientY > rect.bottom ? clientY - rect.bottom : 0;
      if (!best || gap < best.gap) best = { page, gap, rect };
    });
    const hit = best as { page: number; gap: number; rect: DOMRect } | null;
    return hit ? { page: hit.page, x: (clientX - hit.rect.left) / hit.rect.width, y: (clientY - hit.rect.top) / hit.rect.height } : null;
  };

  /** The first height at or below `y` where a box of this size covers nothing already placed (or `y` if the page is full). */
  const clearOf = (page: number, x: number, y: number, w: number, h: number) => {
    let at = y;
    for (let i = 0; i < MAX_MARKS; i++) {
      const hit = marks.find((m) => m.page === page && x < m.x + m.w && m.x < x + w && at < m.y + m.h && m.y < at + h);
      if (!hit) return at;
      at = hit.y + hit.h + 0.005;
      if (at + h > 1) return y;
    }
    return y;
  };

  /** The picture's id on this form, adding it if it isn't on the form yet. */
  const bring = (src: Source): string | null => {
    if (!src.image) return null;
    if (src.imageId) return src.imageId;
    const same = images.find((i) => i.kind === src.kind && i.image === src.image && (src.kind !== "extra" || i.name === src.name));
    if (same) return same.id;
    const id = newId();
    setImages((list) => [...list, { id, kind: src.kind, name: src.name, image: src.image! }]);
    const from = src.from!;
    setAdded((a) => ({ ...a, [id]: "kind" in from ? { id, kind: from.kind, name: src.name, image: src.image! } : { id, ...from } }));
    return id;
  };

  /** `at` is the middle of the new one. A tapped one (not dragged to a spot) steps down past anything already there, so it doesn't hide it. */
  const place = async (src: Source, at: { page: number; x: number; y: number }, tapped = false) => {
    if (!pdf) return;
    if (marks.length >= MAX_MARKS) { setError(`A form can hold ${MAX_MARKS} signatures and stamps.`); return; }
    const size = pdf.pages[at.page];
    const ratio = src.image ? await imageSize(src.image) : 4;
    const stamp = src.kind === "hospital_stamp" || src.kind === "doctor_stamp";
    let w = stamp ? 0.17 : 0.22;
    let h = (w * size.width) / ratio / size.height;
    const most = stamp ? 0.13 : 0.06;
    if (h > most) { w *= most / h; h = most; }
    h = Math.max(h, 0.025) + (src.kind === "extra" ? LABEL_ROOM / size.height : 0);
    const spot = { x: clamp(at.x - w / 2, 0, 1 - w), y: clamp(at.y - h / 2, 0, 1 - h) };
    if (tapped) spot.y = clearOf(at.page, spot.x, spot.y, w, h);
    const mark: Draft = { id: newId(), imageId: bring(src), kind: src.kind, label: src.kind === "extra" ? src.label : "", page: at.page, ...spot, w, h };
    change((m) => [...m, mark]);
    setSelected(mark.id);
  };
  const placeHere = (src: Source) => { if (pdf) void place(src, visible(), true); };

  /** Dragging from the tray. A press that doesn't travel is a tap, which puts it in the middle of what is on screen. */
  const startTray = (src: Source) => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const from = { x: e.clientX, y: e.clientY };
    let travelled = false;
    const move = (ev: PointerEvent) => {
      if (!travelled && Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < 8) return;
      travelled = true;
      setGhost({ x: ev.clientX, y: ev.clientY, src });
    };
    const end = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      setGhost(null);
      if (ev.type === "pointercancel") return;
      if (!travelled) { placeHere(src); return; }
      const view = scroller.current!.getBoundingClientRect();
      if (ev.clientX < view.left || ev.clientX > view.right || ev.clientY < view.top || ev.clientY > view.bottom) return;
      const at = pageAt(ev.clientX, ev.clientY);
      if (at) void place(src, at);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  /** Moving a placed one (across pages too), or resizing it from its corner. */
  const startMark = (mark: Draft, mode: "move" | "size") => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    setSelected(mark.id);
    const start = pageAt(e.clientX, e.clientY);
    if (!start) return;
    const grab = { x: start.x - mark.x, y: start.y - mark.y };
    const rect = pageRefs.current[mark.page]!.getBoundingClientRect();
    const from = { x: e.clientX, y: e.clientY };
    let travelled = false;
    const move = (ev: PointerEvent) => {
      if (!travelled && Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < 3) return;
      travelled = true;
      if (mode === "size") {
        const w = clamp(mark.w + (ev.clientX - from.x) / rect.width, 0.04, 1 - mark.x);
        const h = clamp(mark.h + (ev.clientY - from.y) / rect.height, 0.015, 1 - mark.y);
        change((list) => list.map((m) => (m.id === mark.id ? { ...m, w, h } : m)));
        return;
      }
      const view = scroller.current!.getBoundingClientRect();
      if (ev.clientY < view.top + 40) scroller.current!.scrollTop -= 14;
      else if (ev.clientY > view.bottom - 40) scroller.current!.scrollTop += 14;
      const at = pageAt(ev.clientX, ev.clientY);
      if (at) change((list) => list.map((m) => (m.id === mark.id ? { ...m, page: at.page, x: clamp(at.x - grab.x, 0, 1 - m.w), y: clamp(at.y - grab.y, 0, 1 - m.h) } : m)));
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  const current = marks.find((m) => m.id === selected) ?? null;
  const fresh = (m: Draft, patch: Partial<Draft>): Draft => ({ id: newId(), imageId: m.imageId, kind: m.kind, label: m.label, page: m.page, x: m.x, y: m.y, w: m.w, h: m.h, ...patch });

  const paste = () => {
    if (!clipboard || !pdf) return;
    if (marks.length >= MAX_MARKS) { setError(`A form can hold ${MAX_MARKS} signatures and stamps.`); return; }
    const at = visible();
    const x = clamp(at.x - clipboard.w / 2, 0, 1 - clipboard.w);
    const copy = fresh(clipboard, { page: at.page, x, y: clearOf(at.page, x, clamp(at.y - clipboard.h / 2, 0, 1 - clipboard.h), clipboard.w, clipboard.h) });
    change((m) => [...m, copy]);
    setSelected(copy.id);
  };
  const everyPage = () => {
    if (!current || !pdf) return;
    const copies = pdf.pages.map((_, page) => page).filter((page) => page !== current.page && !marks.some((m) => m.page === page && m.imageId === current.imageId && m.label === current.label && Math.abs(m.x - current.x) < 0.004 && Math.abs(m.y - current.y) < 0.004)).map((page) => fresh(current, { page }));
    if (marks.length + copies.length > MAX_MARKS) { setError(`A form can hold ${MAX_MARKS} signatures and stamps.`); return; }
    change((m) => [...m, ...copies]);
  };
  const remove = (id: string) => { change((m) => m.filter((x) => x.id !== id)); setSelected(null); };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (capture || (e.target instanceof Element && e.target.closest("input, select, textarea"))) return;
      const cmd = e.ctrlKey || e.metaKey;
      if (cmd && e.key.toLowerCase() === "v") { e.preventDefault(); paste(); return; }
      if (!current) return;
      if (cmd && e.key.toLowerCase() === "c") { e.preventDefault(); setClipboard(current); return; }
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); remove(current.id); return; }
      const step = e.shiftKey ? 0.01 : 0.002;
      const d = e.key === "ArrowLeft" ? [-step, 0] : e.key === "ArrowRight" ? [step, 0] : e.key === "ArrowUp" ? [0, -step] : e.key === "ArrowDown" ? [0, step] : null;
      if (d) { e.preventDefault(); change((list) => list.map((m) => (m.id === current.id ? { ...m, x: clamp(m.x + d[0], 0, 1 - m.w), y: clamp(m.y + d[1], 0, 1 - m.h) } : m))); }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  // ── Saved signatures and stamps ──
  const keep = (kind: SavedAssetKind) => async (image: string) => {
    setLibrary(await api.put<LibraryItem[]>("/form-signing/library", { kind, image, ...(kind === "hospital_stamp" ? {} : { doctorId }) }));
  };
  const forget = async (item: LibraryItem) => {
    if (!confirm(`Remove the saved ${MARK_LABELS[item.kind].toLowerCase()}? Forms it is already on keep it.`)) return;
    try {
      await api.del(`/form-signing/library?assetId=${item.assetId}`);
      setLibrary((list) => list.filter((l) => l.assetId !== item.assetId));
    } catch (e) { setError(e instanceof Error ? e.message : "Couldn't remove it."); }
  };

  /** A patient's signature kept on this form, taken off it altogether: from the tray and from every place it was put. */
  const deletePatient = (id: string) => {
    const places = marks.filter((m) => m.imageId === id).length;
    if (!confirm(`Delete this patient signature from the form?${places ? ` It also comes off the ${places === 1 ? "place" : `${places} places`} it is in.` : ""}`)) return;
    change((list) => list.filter((m) => m.imageId !== id));
    setImages((list) => list.filter((i) => i.id !== id));
    setAdded((a) => Object.fromEntries(Object.entries(a).filter(([key]) => key !== id)));
    if (signing.images.some((i) => i.id === id)) setDropped((d) => [...d, id]);
    if (clipboard?.imageId === id) setClipboard(null);
    setSelected(null);
  };

  // ── The insurer's own fixed places (pre-auth) ──
  const movable = formPictures ? (Object.keys(formPictures.onForm) as AutoKind[]).filter((k) => !takenOver.includes(k)) : [];
  const takeOver = async () => {
    if (!formPictures || !pdf) return;
    const places = await formPictures.fixed();
    const kinds = movable.filter((k) => places[k]?.length);
    if (kinds.length === 0) { setError("This insurer's form has no fixed place for the pictures on it. Drag them where you want them."); return; }
    const made: Draft[] = [];
    for (const k of kinds) {
      const own = formPictures.onForm[k]!;
      const id = bring({ key: k, kind: AUTO_TO_KIND[k], name: own.name, image: own.image, label: "", from: { auto: k } });
      for (const p of places[k]!) made.push({ id: newId(), imageId: id, kind: AUTO_TO_KIND[k], label: "", ...p });
    }
    change((m) => [...m, ...made]);
    setTakenOver((t) => [...t, ...kinds]);
  };

  const save = async () => {
    setSaving(true); setError("");
    try {
      const used = new Set(marks.map((m) => m.imageId));
      await api.put(`/form-signing/${signing.formType}/${signing.formRef}?formKey=${signing.formKey}`, {
        version: signing.version, takenOver, dropImages: dropped,
        newImages: Object.values(added).filter((a) => used.has(a.id)),
        marks: marks.map(({ id, imageId, kind, label, page, x, y, w, h }) => ({ id, imageId, kind, label, page, x, y, w, h })),
      });
      onSaved();
      onClose();
    } catch (e) { setError(e instanceof Error ? e.message : "Couldn't save."); }
    finally { setSaving(false); }
  };
  const captured = async (image: string) => {
    if (!capture) return;
    if (capture.done) return capture.done(image);
    const kind = capture.forNew!, name = kind === "extra" ? capture.title : "Patient";
    await place({ key: "new", kind, name, image, label: kind === "extra" ? name : "", from: { kind } }, visible(), true);
  };
  const close = () => { if (!dirty || confirm("Close without saving your changes?")) onClose(); };

  // ── The tray ──
  const tile = (src: Source, note?: string, onForget?: () => void, forgetText = "Remove saved") => (
    <div key={src.key} className="flex w-[130px] shrink-0 flex-col gap-1 lg:w-[124px]">
      <button type="button" onPointerDown={startTray(src)} onClick={(e) => { if (e.detail === 0) placeHere(src); }} disabled={!pdf} aria-label={`Place ${MARK_LABELS[src.kind]}: ${src.name}`}
        title="Drag onto the form, or tap to place it" className="flex h-[58px] cursor-grab touch-none select-none items-center justify-center rounded-[8px] border border-[color:var(--line)] p-1 hover:border-[color:var(--brand)] disabled:opacity-50" style={{ background: CHECKER }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {src.image ? <img src={src.image} alt="" draggable={false} className="max-h-full max-w-full object-contain" /> : <span className="rounded bg-white px-2 text-[11px] text-[#555]">Empty box</span>}
      </button>
      <span className="truncate text-[11px] text-[color:var(--ink-soft)]" title={src.name}>{note ?? src.name}</span>
      {onForget && <button type="button" onClick={onForget} className="cursor-pointer self-start text-[11px] text-[#c8001a] underline">{forgetText}</button>}
    </div>
  );
  const adders = (title2: string, done: (url: string) => Promise<void>, opts: { isStamp?: boolean; replace?: boolean } = {}) => (
    <div className="flex flex-wrap gap-2">
      {!opts.isStamp && <button type="button" className={btn} onClick={() => setCapture({ how: "draw", title: title2, done })}><PenLine size={13} /> Draw</button>}
      <button type="button" className={btn} onClick={() => setCapture({ how: "upload", title: title2, isStamp: opts.isStamp, done })}><Upload size={13} /> {opts.replace ? "Replace" : "Upload"}</button>
    </div>
  );
  const heading = (t: string) => <p className="text-[11px] font-medium uppercase tracking-wider text-[color:var(--ink-soft)]">{t}</p>;

  const stamp = library.find((l) => l.kind === "hospital_stamp");
  const ofDoctor = (kind: SavedAssetKind) => library.filter((l) => l.kind === kind && l.doctorId === doctorId);
  const doctorName = signing.doctors.find((d) => d.id === doctorId)?.name ?? "";
  const fromLibrary = (l: LibraryItem): Source => ({ key: `asset-${l.assetId}`, kind: l.kind, name: l.name, image: l.image, label: "", from: { assetId: l.assetId } });
  const patientSources: Source[] = [
    ...(formPictures?.onForm.patientSignature && !images.some((i) => i.image === formPictures.onForm.patientSignature!.image) ? [{ key: "form-patient", kind: "patient" as const, name: formPictures.onForm.patientSignature.name, image: formPictures.onForm.patientSignature.image, label: "", from: { auto: "patientSignature" as const } }] : []),
    ...images.filter((i) => i.kind === "patient").map((i) => ({ key: i.id, kind: i.kind, name: i.name, image: i.image, label: "", imageId: i.id })),
  ];
  const extras: Source[] = images.filter((i) => i.kind === "extra").map((i) => ({ key: i.id, kind: i.kind, name: i.name, image: i.image, label: i.name, imageId: i.id }));
  const missing = pdf ? marks.filter((m) => m.page >= pdf.pages.length).length : 0;

  // Drawn straight into the page's body, above the side menu and top bar.
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Signatures and stamps" className="fixed inset-0 z-[70] flex flex-col bg-[color:var(--surface)]">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-[color:var(--line)] px-3 py-2">
        <div className="min-w-0 flex-1 basis-full sm:basis-0">
          <p className="truncate text-[15px] font-medium text-[color:var(--ink)]">Signatures and stamps</p>
          <p className="truncate text-[12px] text-[color:var(--ink-soft)]">{title}</p>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Zoom out" className={btn} onClick={() => setZoom((z) => clamp(z - 0.25, 0.5, 3))}><Minus size={14} /></button>
          <span className="w-[42px] text-center text-[12px] text-[color:var(--ink-soft)]">{Math.round(zoom * 100)}%</span>
          <button type="button" aria-label="Zoom in" className={btn} onClick={() => setZoom((z) => clamp(z + 0.25, 0.5, 3))}><Plus size={14} /></button>
        </div>
        <button type="button" onClick={save} disabled={!dirty || saving} className="h-[34px] cursor-pointer rounded-full bg-[color:var(--brand)] px-5 text-[13px] text-white hover:bg-[color:var(--brand-hover)] disabled:cursor-not-allowed disabled:opacity-50">{saving ? "Saving…" : "Save"}</button>
        <button type="button" onClick={close} aria-label="Close" className={btn}><X size={14} /></button>
      </div>
      {error && <p role="alert" className="shrink-0 bg-[#ffe9e9] px-3 py-2 text-[13px] text-[#c8001a]">{error}</p>}
      {missing > 0 && <p className="shrink-0 bg-[#fff6dd] px-3 py-2 text-[13px] text-[#7a4a00]">{missing} placed on a page this form no longer has, so not printed. <button type="button" className="cursor-pointer font-medium underline" onClick={() => change((m) => m.filter((x) => x.page < pdf!.pages.length))}>Remove them</button></p>}

      <div className="flex min-h-0 flex-1 flex-col-reverse lg:flex-row">
        <aside className="max-h-[36dvh] shrink-0 overflow-y-auto border-t border-[color:var(--line)] p-3 lg:max-h-none lg:w-[300px] lg:border-r lg:border-t-0">
          <p className="mb-3 text-[12px] text-[color:var(--ink-soft)]">Drag one onto the form, or tap it to place it in the middle of the page you are looking at.</p>
          <div className="flex flex-col gap-4">
            {movable.length > 0 && (
              <button type="button" className={`${btn} h-auto py-2`} disabled={!pdf} onClick={() => void takeOver()}>Move the ones already printed on this form</button>
            )}
            {takenOver.length > 0 && (
              <button type="button" className={`${btn} h-auto py-2`} onClick={() => {
                const autoImages = new Set(images.filter((i) => takenOver.some((k) => AUTO_TO_KIND[k] === i.kind && formPictures?.onForm[k]?.image === i.image)).map((i) => i.id));
                change((m) => m.filter((x) => !x.imageId || !autoImages.has(x.imageId)));
                setTakenOver([]);
              }}><Eraser size={13} /> Put the printed ones back in the insurer&apos;s places</button>
            )}

            <section className="flex flex-col gap-2">
              {heading("Hospital stamp")}
              {stamp && <div className="flex flex-wrap gap-2">{tile(fromLibrary(stamp), "Hospital stamp", () => void forget(stamp))}</div>}
              {adders("Hospital stamp", keep("hospital_stamp"), { isStamp: true, replace: !!stamp })}
            </section>

            <section className="flex flex-col gap-2">
              {heading("Doctor's signature and stamp")}
              <select aria-label="Doctor" value={doctorId ?? ""} onChange={(e) => setDoctorId(e.target.value ? Number(e.target.value) : null)} className="h-[36px] w-full rounded-[8px] border border-[color:var(--line)] bg-[color:var(--subtle)] px-2 text-[13px] text-[color:var(--ink)]">
                <option value="">Choose a doctor…</option>
                {signing.doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              {doctorId && (["doctor_signature", "doctor_stamp"] as const).map((kind) => {
                const list = ofDoctor(kind);
                const desk = list.find((l) => !l.own);
                return (
                  <div key={kind} className="flex flex-col gap-1">
                    <div className="flex flex-wrap gap-2">{list.map((l) => tile(fromLibrary(l), `${kind === "doctor_signature" ? "Signature" : "Stamp"}${l.own ? " (their own)" : ""}`, l.own ? undefined : () => void forget(l)))}</div>
                    {!list.some((l) => l.own) && (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="w-full text-[11px] text-[color:var(--ink-soft)]">{desk ? "" : `No ${kind === "doctor_signature" ? "signature" : "stamp"} saved yet`}</span>
                        {adders(`${doctorName}: ${kind === "doctor_signature" ? "signature" : "stamp"}`, keep(kind), { isStamp: kind === "doctor_stamp", replace: !!desk })}
                      </div>
                    )}
                  </div>
                );
              })}
            </section>

            <section className="flex flex-col gap-2">
              {heading("Patient's signature")}
              {patientSources.length > 0 && <div className="flex flex-wrap gap-2">{patientSources.map((s) => tile(s, undefined, s.imageId && s.image !== formPictures?.onForm.patientSignature?.image ? () => deletePatient(s.imageId!) : undefined, "Delete"))}</div>}
              {<div className="flex flex-wrap gap-2">
                <button type="button" className={btn} onClick={() => setCapture({ how: "draw", title: "Patient's signature", forNew: "patient" })}><PenLine size={13} /> Draw</button>
                <button type="button" className={btn} onClick={() => setCapture({ how: "upload", title: "Patient's signature", forNew: "patient" })}><Upload size={13} /> Upload</button>
              </div>}
            </section>

            <section className="flex flex-col gap-2">
              {heading("Extra signature")}
              <input value={extraName} onChange={(e) => setExtraName(e.target.value)} maxLength={80} placeholder="Signer's name or role, e.g. Witness" aria-label="Signer's name or role" className="h-[36px] w-full rounded-[8px] border border-[color:var(--line)] bg-[color:var(--subtle)] px-3 text-[13px] text-[color:var(--ink)]" />
              {extras.length > 0 && <div className="flex flex-wrap gap-2">{extras.map((s) => tile(s))}</div>}
              <div className="flex flex-wrap gap-2">
                <button type="button" className={btn} disabled={!extraName.trim()} onClick={() => setCapture({ how: "draw", title: extraName.trim(), forNew: "extra" })}><PenLine size={13} /> Draw</button>
                <button type="button" className={btn} disabled={!extraName.trim()} onClick={() => setCapture({ how: "upload", title: extraName.trim(), forNew: "extra" })}><Upload size={13} /> Upload</button>
                <button type="button" className={btn} disabled={!extraName.trim() || !pdf} onClick={() => placeHere({ key: "blank", kind: "extra", name: extraName.trim(), image: null, label: extraName.trim() })}><Plus size={13} /> Empty box</button>
              </div>
              {!extraName.trim() && <p className="text-[11px] text-[color:var(--ink-soft)]">Type the signer&apos;s name or role first.</p>}
            </section>
          </div>
        </aside>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-[color:var(--line)] px-3 py-1">
            <button type="button" className={btn} disabled={!current} onClick={() => current && setClipboard(current)}><Copy size={13} /> Copy</button>
            <button type="button" className={btn} disabled={!clipboard || !pdf} onClick={paste}><ClipboardPaste size={13} /> Paste</button>
            <button type="button" className={btn} disabled={!current || (pdf?.pages.length ?? 0) < 2} onClick={everyPage}><CopyPlus size={13} /> Same spot on every page</button>
            <button type="button" className={btn} disabled={!current} onClick={() => current && remove(current.id)}><Trash2 size={13} /> Remove</button>
            <span className="whitespace-nowrap text-[11px] text-[color:var(--ink-soft)]">
              {current ? (current.placedBy ? `Placed by ${current.placedBy}, ${when(current.placedAt)}${current.movedBy ? ` · moved by ${current.movedBy}, ${when(current.movedAt)}` : ""}` : "Not saved yet") : `${marks.length} placed`}
            </span>
          </div>
          <div ref={scroller} onPointerDown={() => setSelected(null)} className="min-h-0 flex-1 overflow-auto bg-[color:var(--subtle)] p-3">
            {!pdf ? <p className="py-16 text-center text-[14px] text-[color:var(--ink-soft)]">Opening the form…</p> : (
              <div className="mx-auto flex flex-col gap-3" style={{ width }}>
                {pdf.pages.map((size, i) => (
                  <PageView key={i} pdf={pdf} index={i} width={width} height={(width * size.height) / size.width} root={scroller} refEl={(el) => { pageRefs.current[i] = el; }}>
                    {marks.filter((m) => m.page === i).map((m) => {
                      const img = images.find((x) => x.id === m.imageId);
                      const on = m.id === selected;
                      const px = width / size.width;
                      const room = m.kind === "extra" && m.label ? Math.min(LABEL_ROOM, (m.h * size.height) / 2) : 0;
                      return (
                        <div key={m.id} data-mark={m.kind} role="button" tabIndex={0} aria-label={`${MARK_LABELS[m.kind]} on page ${i + 1}: ${img?.name ?? m.label}`}
                          onPointerDown={startMark(m, "move")} onFocus={() => setSelected(m.id)}
                          className={`absolute cursor-move touch-none select-none ${on ? "outline outline-2 outline-[color:var(--brand)]" : "outline-dashed outline-1 outline-[#7a8bd0]"}`}
                          style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%`, width: `${m.w * 100}%`, height: `${m.h * 100}%` }}>
                          <div className="absolute left-0 right-0 top-0 flex items-center justify-center" style={{ bottom: room * px }}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            {img ? <img src={img.image} alt="" draggable={false} className="h-full w-full object-contain" /> : <span className="absolute bottom-0 left-0 right-0 border-b border-[#0d1a73]" />}
                          </div>
                          {room > 0 && <span className="absolute bottom-0 left-0 right-0 overflow-hidden whitespace-nowrap text-center leading-none text-[#0d1a73]" style={{ fontSize: Math.min(LABEL_SIZE, room * 0.75) * px, height: room * px }}>{m.label}</span>}
                          {on && <>
                            <button type="button" aria-label="Remove" onPointerDown={(e) => e.stopPropagation()} onClick={() => remove(m.id)} className="absolute -right-3 -top-3 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-[#c8001a] text-white"><X size={13} /></button>
                            <span aria-label="Resize" role="slider" aria-valuenow={Math.round(m.w * 100)} onPointerDown={startMark(m, "size")} className="absolute -bottom-3 -right-3 h-6 w-6 cursor-nwse-resize touch-none rounded-full border-2 border-white bg-[color:var(--brand)]" />
                          </>}
                        </div>
                      );
                    })}
                  </PageView>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {ghost && (
        <div className="pointer-events-none fixed z-[71] flex h-[50px] w-[110px] -translate-x-1/2 -translate-y-1/2 items-center justify-center opacity-80" style={{ left: ghost.x, top: ghost.y }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {ghost.src.image ? <img src={ghost.src.image} alt="" className="max-h-full max-w-full object-contain" /> : <span className="border-b border-black bg-white px-3 text-[12px] text-black">{ghost.src.label}</span>}
        </div>
      )}
      <DrawModal open={capture?.how === "draw"} onClose={() => setCapture(null)} onSave={captured} title={capture?.title} subtitle="Sign in the box below with a finger, a stylus or the mouse." />
      <SignatureUploadModal open={capture?.how === "upload"} onClose={() => setCapture(null)} onSave={captured} title={capture?.title ?? ""} isStamp={capture?.isStamp} />
    </div>,
    document.body,
  );
}

/** One page of the form. It is drawn when it comes near the screen and let go when far away, so long forms stay light on phones. */
function PageView({ pdf, index, width, height, root, refEl, children }: { pdf: LoadedPdf; index: number; width: number; height: number; root: React.RefObject<HTMLDivElement | null>; refEl: (el: HTMLDivElement | null) => void; children: React.ReactNode }) {
  const holder = useRef<HTMLDivElement | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(index < 2);
  useEffect(() => {
    const watch = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { root: root.current, rootMargin: "600px 0px" });
    watch.observe(holder.current!);
    return () => watch.disconnect();
  }, [root]);
  useEffect(() => {
    const c = canvas.current;
    if (!c || width <= 0) return;
    if (!near) { c.width = 0; c.height = 0; return; }
    return drawPage(pdf, index, c, width);
  }, [pdf, index, width, near]);
  return (
    <div>
      <div ref={(el) => { holder.current = el; refEl(el); }} data-page={index} className="relative bg-white shadow" style={{ width, height }}>
        <canvas ref={canvas} className="pointer-events-none absolute inset-0 h-full w-full" />
        {children}
      </div>
      <p className="mt-1 text-center text-[11px] text-[color:var(--ink-soft)]">Page {index + 1} of {pdf.pages.length}</p>
    </div>
  );
}
