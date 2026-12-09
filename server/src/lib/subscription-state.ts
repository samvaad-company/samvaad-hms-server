/**
 * Where a hospital stands on its Samvaad HMS subscription, worked out from dates alone (no clock reads, no database), so the same
 * answer is used by the access gate, the root-admin lists and the tests.
 *
 *   none      no subscription recorded: never flagged, never blocked (how every hospital worked before the panel existed)
 *   active    expiry is more than `windowDays` away
 *   expiring  expiry is within `windowDays` (and not past)
 *   expired   past the expiry date but still inside the grace days: flagged, still working
 *   blocked   past expiry + grace days, and the hospital is set to be blocked automatically
 *   lapsed    past expiry + grace days, but the hospital is only flagged (auto-block off)
 */
export type SubscriptionState = "none" | "active" | "expiring" | "expired" | "blocked" | "lapsed";

export const RENEWAL_WINDOW_DAYS = 30;

const DAY = 86_400_000;
const parse = (ymd: string): number => Date.parse(`${ymd}T00:00:00Z`);
export const isYmd = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(parse(v));

/** Whole days from `today` to `date` (negative once `date` has passed). */
export function daysBetween(today: string, date: string): number {
  return Math.round((parse(date) - parse(today)) / DAY);
}

export function addDays(ymd: string, days: number): string {
  return new Date(parse(ymd) + days * DAY).toISOString().slice(0, 10);
}

/** Adds calendar months, keeping the day where it exists and clamping to the month's last day otherwise (31 Jan + 1 month = 28/29 Feb). */
export function addMonths(ymd: string, months: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = total % 12;
  const last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  return `${String(ny).padStart(4, "0")}-${String(nm + 1).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

export const CYCLE_MONTHS: Record<string, number> = { monthly: 1, quarterly: 3, "half-yearly": 6, yearly: 12 };

export interface SubscriptionFacts { expires_on: string; grace_days: number; enforce: boolean }

export function subscriptionState(sub: SubscriptionFacts | null | undefined, today: string, windowDays = RENEWAL_WINDOW_DAYS): { state: SubscriptionState; daysLeft: number | null; blockOn: string | null } {
  if (!sub || !isYmd(sub.expires_on)) return { state: "none", daysLeft: null, blockOn: null };
  const daysLeft = daysBetween(today, sub.expires_on);
  const grace = Math.max(0, Math.floor(Number(sub.grace_days) || 0));
  const blockOn = addDays(sub.expires_on, grace + 1);
  if (daysLeft >= 0) return { state: daysLeft <= windowDays ? "expiring" : "active", daysLeft, blockOn };
  if (-daysLeft <= grace) return { state: "expired", daysLeft, blockOn };
  return { state: sub.enforce ? "blocked" : "lapsed", daysLeft, blockOn };
}
