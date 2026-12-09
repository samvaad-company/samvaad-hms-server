"use client";
import { useEffect, useState, type ReactNode } from "react";
import { errorText } from "@/lib/api";
import type { Hospital, PayStatus, SubState } from "@/lib/types";

export function Badge({ tone, children }: { tone: "ok" | "warn" | "bad" | "info" | "gray"; children: ReactNode }) {
  return <span className={`badge b-${tone}`}>{children}</span>;
}

export const SUB_BADGE: Record<SubState, { tone: "ok" | "warn" | "bad" | "info" | "gray"; label: string }> = {
  none: { tone: "gray", label: "No subscription" }, active: { tone: "ok", label: "Active" }, expiring: { tone: "warn", label: "Expiring soon" },
  expired: { tone: "bad", label: "Expired (grace)" }, blocked: { tone: "bad", label: "Blocked" }, lapsed: { tone: "bad", label: "Lapsed (flag only)" },
};
export const PAY_BADGE: Record<PayStatus, { tone: "ok" | "warn" | "bad" | "info" | "gray"; label: string }> = {
  none: { tone: "gray", label: "No invoices" }, paid: { tone: "ok", label: "Paid" }, pending: { tone: "warn", label: "Pending" }, overdue: { tone: "bad", label: "Overdue" },
};

export function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: "bad" | "warn" | "ok" }) {
  return <div className="stat"><span>{label}</span><b style={tone ? { color: `var(--${tone})` } : undefined}>{value}</b></div>;
}

export function Switch({ checked, onChange, disabled, label }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  return <label className="switch" aria-label={label}><input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /><i /></label>;
}

export function Notice({ error, ok }: { error?: string | null; ok?: string | null }) {
  if (error) return <div className="msg err" role="alert">{error}</div>;
  if (ok) return <div className="msg okm" role="status">{ok}</div>;
  return null;
}

/** Loads data on mount and whenever `deps` change; `reload` fetches again. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    load().then((d) => { if (live) { setData(d); setError(null); } }).catch((e) => { if (live) setError(errorText(e)); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { data, error, reload: () => setTick((t) => t + 1), setData };
}

export function AccessBadge({ h }: { h: Hospital }) {
  if (h.blockedCode === "SUBSCRIPTION_EXPIRED") return <Badge tone="bad">Blocked · expired</Badge>;
  if (h.status === "Removed") return <Badge tone="gray">Removed</Badge>;
  if (h.blocked) return <Badge tone="bad">Disabled</Badge>;
  return <Badge tone="ok">Active</Badge>;
}
