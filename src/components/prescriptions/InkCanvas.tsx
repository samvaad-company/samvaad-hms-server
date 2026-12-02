"use client";

/**
 * The drawing surface over a sheet. A pen (or mouse) writes; a finger scrolls the page instead, so a resting palm leaves no marks,
 * unless "write with finger" is on. The pen's side button or eraser end rubs out.
 */
import { useEffect, useRef, type PointerEvent, type RefObject } from "react";
import { SHEET_H, SHEET_W } from "@/components/prescriptions/HandwritingSheet";

export interface Stroke {
  color: string;
  size: number;
  erase: boolean;
  /** x, y in sheet units and pen pressure 0 to 1. */
  points: [number, number, number][];
}

/** Ink pixels per sheet unit: about 150 dots per inch on A4. */
const RES = 1.45;

function segment(ctx: CanvasRenderingContext2D, s: Stroke, from: [number, number, number], to: [number, number, number]) {
  ctx.globalCompositeOperation = s.erase ? "destination-out" : "source-over";
  ctx.strokeStyle = s.color;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = (s.erase ? 22 : s.size * (0.5 + to[2])) * RES;
  ctx.beginPath();
  ctx.moveTo(from[0] * RES, from[1] * RES);
  ctx.lineTo(to[0] * RES, to[1] * RES);
  ctx.stroke();
}

function paint(canvas: HTMLCanvasElement, strokes: Stroke[]) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (const s of strokes) s.points.forEach((p, i) => segment(ctx, s, s.points[Math.max(0, i - 1)], p));
}

/** One page's ink as a transparent PNG, for saving. */
export function inkPng(strokes: Stroke[]): string {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(SHEET_W * RES);
  canvas.height = Math.round(SHEET_H * RES);
  paint(canvas, strokes);
  return canvas.toDataURL("image/png");
}

export function InkCanvas({ strokes, onStroke, color, size, erase, fingerWrites, scroller }: {
  strokes: Stroke[];
  onStroke: (s: Stroke) => void;
  color: string;
  size: number;
  erase: boolean;
  fingerWrites: boolean;
  scroller: RefObject<HTMLDivElement | null>;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef<{ id: number; stroke: Stroke } | null>(null);
  const swipe = useRef<{ id: number; y: number } | null>(null);

  useEffect(() => { if (canvas.current) paint(canvas.current, strokes); }, [strokes]);

  const at = (e: { clientX: number; clientY: number; pressure: number; pointerType: string }): [number, number, number] => {
    const r = canvas.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * SHEET_W, ((e.clientY - r.top) / r.height) * SHEET_H, e.pointerType === "pen" ? e.pressure || 0.5 : 0.5];
  };

  function down(e: PointerEvent<HTMLCanvasElement>) {
    if (e.pointerType === "touch" && !fingerWrites) {
      if (!live.current) swipe.current = { id: e.pointerId, y: e.clientY };
      return;
    }
    if (live.current || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.preventDefault();
    swipe.current = null; // a palm that landed first stops scrolling once the pen touches
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the stroke still draws without capture */ }
    const rubber = erase || (e.pointerType === "pen" && (e.buttons & (2 | 32)) !== 0);
    const stroke: Stroke = { color, size, erase: rubber, points: [at(e)] };
    live.current = { id: e.pointerId, stroke };
    const ctx = canvas.current!.getContext("2d")!;
    segment(ctx, stroke, stroke.points[0], stroke.points[0]);
  }

  function move(e: PointerEvent<HTMLCanvasElement>) {
    if (swipe.current?.id === e.pointerId) {
      scroller.current?.scrollBy(0, swipe.current.y - e.clientY);
      swipe.current.y = e.clientY;
      return;
    }
    const now = live.current;
    if (!now || now.id !== e.pointerId) return;
    const ctx = canvas.current!.getContext("2d")!;
    const fine = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const ev of fine.length ? fine : [e.nativeEvent]) {
      const p = at(ev);
      segment(ctx, now.stroke, now.stroke.points[now.stroke.points.length - 1], p);
      now.stroke.points.push(p);
    }
  }

  function up(e: PointerEvent<HTMLCanvasElement>) {
    if (swipe.current?.id === e.pointerId) swipe.current = null;
    if (live.current?.id !== e.pointerId) return;
    const done = live.current.stroke;
    live.current = null;
    onStroke(done);
  }

  return (
    <canvas
      ref={canvas}
      aria-label="Writing area"
      width={Math.round(SHEET_W * RES)}
      height={Math.round(SHEET_H * RES)}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onContextMenu={(e) => e.preventDefault()}
      style={{ width: "100%", height: "100%", touchAction: "none", userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none", cursor: "crosshair", display: "block" }}
    />
  );
}
