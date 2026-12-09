/**
 * Whether a hospital's tenant is open, and which modules it has. Sessions are signed tokens that stay valid until they expire, so
 * a hospital the root admin disables (or whose subscription has run out and is set to block) would otherwise keep working for
 * everyone already signed in. The answer is kept for a few seconds (one read per hospital, not one per request) and dropped right
 * away when it is changed in this process; another API process sees the change within the TTL.
 *
 * A hospital is closed when its status is not Active (Paused / Removed — the root admin's "disable" sets Paused with a reason), or
 * when its subscription is past expiry + grace days and the hospital is set to block automatically.
 */
import { localDate } from "@/lib/clock";
import { subscriptionState } from "@/lib/subscription-state";

const TTL_MS = 10_000;

export type AccessCode = "HOSPITAL_DISABLED" | "SUBSCRIPTION_EXPIRED";
export interface HospitalAccess {
  open: boolean;
  code?: AccessCode;
  /** What staff are told when they are turned away. */
  message?: string;
  /** Module key -> false for the ones switched off; a module that is absent is on. */
  modules: Record<string, boolean>;
}

const cache = new Map<number, { access: HospitalAccess; at: number }>();

/** Reads the hospital, its control record and its subscription, and works out the answer. Not cached. */
export async function computeHospitalAccess(hospitalId: number, today = localDate()): Promise<HospitalAccess> {
  const { hospitalsRepo, hospitalControlsRepo, hospitalSubscriptionsRepo } = await import("@/repositories");
  const byHospital = [{ column: "hospital_id", op: "eq" as const, value: hospitalId }];
  const [row, control, sub] = await Promise.all([
    hospitalsRepo.getRow(hospitalId).catch(() => null),
    hospitalControlsRepo.findRow(byHospital).catch(() => null),
    hospitalSubscriptionsRepo.findRow(byHospital).catch(() => null),
  ]);
  const modules = control?.modules && typeof control.modules === "object" ? control.modules : {};
  if (!row) return { open: true, modules };
  if (row.status !== "Active") {
    const why = control?.disabled_reason?.trim();
    return {
      open: false,
      code: "HOSPITAL_DISABLED",
      message: row.status === "Removed"
        ? "This hospital's account is no longer active on Samvaad HMS."
        : `This hospital's access to Samvaad HMS has been disabled${why ? `: ${why}` : "."} Please contact Samvaad support.`,
      modules,
    };
  }
  const s = subscriptionState(sub, today);
  if (s.state === "blocked" && sub) {
    return { open: false, code: "SUBSCRIPTION_EXPIRED", message: `This hospital's Samvaad HMS subscription expired on ${sub.expires_on}. Please contact Samvaad support to renew.`, modules };
  }
  return { open: true, modules };
}

export async function hospitalAccess(hospitalId: number, now = Date.now()): Promise<HospitalAccess> {
  const hit = cache.get(hospitalId);
  if (hit && now - hit.at < TTL_MS) return hit.access;
  const access = await computeHospitalAccess(hospitalId);
  cache.set(hospitalId, { access, at: now });
  return access;
}

export async function hospitalIsOpen(hospitalId: number, now = Date.now()): Promise<boolean> {
  return (await hospitalAccess(hospitalId, now)).open;
}

/** Is this module on for the hospital? Unknown or unset modules are on. */
export async function moduleEnabled(hospitalId: number, moduleKey: string): Promise<boolean> {
  return (await hospitalAccess(hospitalId)).modules[moduleKey] !== false;
}

export function forgetHospitalStatus(hospitalId: number): void {
  cache.delete(hospitalId);
}
