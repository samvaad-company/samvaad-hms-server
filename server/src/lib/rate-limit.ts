/**
 * Fixed-window rate limit. Counts live in the database when the driver keeps shared counters (MongoDB), so every API process
 * sees the same limit; otherwise in this process's memory.
 */
import { getDb } from "@/db";
import { RateLimitedError } from "@/lib/errors";

const local = new Map<string, { n: number; expires: number }>();

export async function enforceRate(key: string, max: number, windowMs: number): Promise<void> {
  const db = await getDb();
  let n: number;
  if (db.countHit) n = await db.countHit(key, windowMs);
  else {
    const now = Date.now();
    const id = `${key}|${Math.floor(now / windowMs)}`;
    const hit = local.get(id) ?? { n: 0, expires: now + windowMs };
    n = ++hit.n;
    local.set(id, hit);
    if (local.size > 10_000) for (const [k, v] of local) if (v.expires <= now) local.delete(k);
  }
  if (n > max) throw new RateLimitedError("You're doing that too fast. Wait a moment and try again.", { retryAfterSeconds: Math.ceil((windowMs - (Date.now() % windowMs)) / 1000) });
}
