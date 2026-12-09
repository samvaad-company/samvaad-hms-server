/**
 * Hospital control for the root-admin panel: the list, disabling and re-enabling a hospital, the per-hospital module switches and the
 * dashboard numbers. Every change goes through `audit` (into the hospital's own chain, with the root admin named) and drops the
 * access cache so it takes effect on the next request (tenant-gate.ts / app.ts / mobile gateway enforce it).
 */
import { hospitalsRepo, hospitalControlsRepo, usersRepo } from "@/repositories";
import { type HospitalControlRow, type HospitalRow } from "@/db/tables";
import { type RootSession, rootActor } from "@/auth/root-session";
import { forgetHospitalStatus } from "@/auth/tenant-gate";
import { audit } from "@/services/audit";
import { BadRequestError, NotFoundError } from "@/lib/errors";
import { validate } from "@/lib/validation";
import { localDate } from "@/lib/clock";
import { HMS_MODULES, MODULE_KEYS } from "@shared/types/modules";
import { billingFor, invoicesOf, loadBillingIndex, paymentsOf, RENEWAL_WINDOW_DAYS, type BillingIndex, type HospitalBillingDTO } from "@/services/root-billing-service";
import { aiTrend, aiUsageReport } from "@/services/root-ai-service";

export interface ModuleStateDTO { key: string; label: string; description: string; group: string; enabled: boolean }
export interface HospitalSummaryDTO {
  id: number; code: string; name: string; city: string; state: string; phone: string; email: string;
  status: string; blocked: boolean; blockedReason: string | null; blockedCode: string | null; disabledReason: string; disabledAt: string | null;
  users: number; modulesEnabled: number; modulesTotal: number; billing: HospitalBillingDTO;
}

export function moduleStates(control: HospitalControlRow | null | undefined): ModuleStateDTO[] {
  const map = control?.modules ?? {};
  return HMS_MODULES.map((m) => ({ key: m.key, label: m.label, description: m.description, group: m.group, enabled: map[m.key] !== false }));
}

function summarize(h: HospitalRow, control: HospitalControlRow | null | undefined, idx: BillingIndex, users: number, today: string): HospitalSummaryDTO {
  const billing = billingFor(h.id, idx, today);
  const states = moduleStates(control);
  let blockedReason: string | null = null;
  let blockedCode: string | null = null;
  if (h.status !== "Active") { blockedCode = "HOSPITAL_DISABLED"; blockedReason = control?.disabled_reason || (h.status === "Removed" ? "Removed" : "Disabled by root admin"); }
  else if (billing.subscription?.state === "blocked") { blockedCode = "SUBSCRIPTION_EXPIRED"; blockedReason = `Subscription expired on ${billing.subscription.expiresOn}`; }
  return {
    id: h.id, code: h.code, name: h.name, city: h.city, state: h.state, phone: h.phone, email: h.email,
    status: h.status, blocked: blockedCode != null, blockedReason, blockedCode, disabledReason: control?.disabled_reason ?? "", disabledAt: control?.disabled_at ?? null,
    users, modulesEnabled: states.filter((s) => s.enabled).length, modulesTotal: states.length, billing,
  };
}

async function controlsByHospital(): Promise<Map<number, HospitalControlRow>> {
  const { rows } = await hospitalControlsRepo.listRows({ unpaged: true });
  return new Map(rows.map((r) => [r.hospital_id, r]));
}

export async function listHospitals(): Promise<HospitalSummaryDTO[]> {
  const today = localDate();
  const [{ rows }, controls, idx] = await Promise.all([hospitalsRepo.listRows({ unpaged: true }), controlsByHospital(), loadBillingIndex()]);
  const counts = await Promise.all(rows.map((h) => usersRepo.count({ filters: [{ column: "hospital_id", op: "eq", value: h.id }] } as never)));
  return rows.map((h, i) => summarize(h, controls.get(h.id), idx, counts[i], today)).sort((a, b) => a.name.localeCompare(b.name));
}

async function requireHospital(id: number): Promise<HospitalRow> {
  const h = (await hospitalsRepo.getRow(id)) as HospitalRow | null;
  if (!h) throw new NotFoundError("Hospital");
  return h;
}

export async function hospitalDetail(id: number) {
  const today = localDate();
  const h = await requireHospital(id);
  const [control, idx] = await Promise.all([hospitalControlsRepo.findRow([{ column: "hospital_id", op: "eq", value: id }]), loadBillingIndex(id)]);
  const users = await usersRepo.count({ filters: [{ column: "hospital_id", op: "eq", value: id }] } as never);
  return {
    hospital: summarize(h, control, idx, users, today),
    modules: moduleStates(control),
    invoices: invoicesOf(idx.bills.get(id) ?? [], idx.payments.get(id) ?? [], today),
    payments: paymentsOf(idx.payments.get(id) ?? []),
    ai: { current: (await aiUsageReport(undefined, id)).hospitals[0] ?? null, trend: await aiTrend(id) },
  };
}

async function upsertControl(hospitalId: number, patch: Partial<HospitalControlRow>): Promise<HospitalControlRow> {
  const existing = await hospitalControlsRepo.findRow([{ column: "hospital_id", op: "eq", value: hospitalId }]);
  const row = existing
    ? await hospitalControlsRepo.update(existing.id, patch)
    : await hospitalControlsRepo.create({ hospital_id: hospitalId, modules: {}, disabled_reason: "", disabled_at: null, disabled_by: "", ...patch });
  forgetHospitalStatus(hospitalId);
  return row as HospitalControlRow;
}

const statusSchema = {
  status: { type: "enum", required: true, values: ["Active", "Paused"] },
  reason: { type: "string", required: false, max: 300, default: "" },
} as const;

/** Disable ("Paused", with the reason staff are shown) or re-enable a hospital. */
export async function setHospitalStatus(id: number, input: unknown, root: RootSession): Promise<HospitalSummaryDTO> {
  const h = await requireHospital(id);
  const d = validate(statusSchema, input);
  if (h.status === "Removed") throw new BadRequestError("This hospital was removed; it cannot be enabled from here.");
  if (d.status === "Paused" && !d.reason?.trim()) throw new BadRequestError("Give a reason; staff of the hospital are shown it.");
  await hospitalsRepo.update(id, { status: d.status });
  const disabling = d.status === "Paused";
  await upsertControl(id, disabling
    ? { disabled_reason: d.reason ?? "", disabled_at: new Date().toISOString(), disabled_by: root.email }
    : { disabled_reason: "", disabled_at: null, disabled_by: "" });
  if (h.status !== d.status) await audit(rootActor(root, id), disabling ? "disable" : "enable", "root:hospital", id, { name: h.name, from: h.status, to: d.status, reason: d.reason ?? "" });
  return (await listHospitals()).find((s) => s.id === id)!;
}

/** `{ modules: { opd: false, lab: true } }`: only the keys given are changed. Unknown keys are refused. */
export async function setHospitalModules(id: number, input: unknown, root: RootSession): Promise<ModuleStateDTO[]> {
  await requireHospital(id);
  const given = (input as { modules?: unknown } | null)?.modules;
  if (!given || typeof given !== "object" || Array.isArray(given)) throw new BadRequestError("Send { modules: { <module>: true | false } }.");
  const entries = Object.entries(given as Record<string, unknown>);
  for (const [k, v] of entries) {
    if (!MODULE_KEYS.includes(k)) throw new BadRequestError(`Unknown module "${k}".`);
    if (typeof v !== "boolean") throw new BadRequestError(`Module "${k}" must be true or false.`);
  }
  const existing = await hospitalControlsRepo.findRow([{ column: "hospital_id", op: "eq", value: id }]);
  const before = { ...(existing?.modules ?? {}) };
  const after: Record<string, boolean> = { ...before };
  for (const [k, v] of entries) after[k] = v as boolean;
  const control = await upsertControl(id, { modules: after });
  const changed = entries.filter(([k, v]) => (before[k] !== false) !== v).map(([k, v]) => `${k}:${v ? "on" : "off"}`);
  if (changed.length) await audit(rootActor(root, id), "set-modules", "root:modules", id, { changed });
  return moduleStates(control);
}

/** The billing board: who is up for renewal, who is overdue, and what is outstanding. */
export async function billingBoard(rawWindow: unknown) {
  const windowDays = Math.min(180, Math.max(1, Math.floor(Number(rawWindow)) || RENEWAL_WINDOW_DAYS));
  const hospitals = await listHospitals();
  const today = localDate();
  const rank = (h: HospitalSummaryDTO) => h.billing.subscription?.daysLeft ?? 9999;
  const renewals = hospitals.filter((h) => { const s = h.billing.subscription; return !!s && (s.state === "expired" || s.state === "blocked" || s.state === "lapsed" || (s.daysLeft != null && s.daysLeft >= 0 && s.daysLeft <= windowDays)); }).sort((a, b) => rank(a) - rank(b));
  return {
    today, windowDays,
    totals: {
      hospitals: hospitals.length,
      paid: hospitals.filter((h) => h.billing.paymentStatus === "paid").length,
      pending: hospitals.filter((h) => h.billing.paymentStatus === "pending").length,
      overdue: hospitals.filter((h) => h.billing.paymentStatus === "overdue").length,
      noInvoices: hospitals.filter((h) => h.billing.paymentStatus === "none").length,
      outstanding: Math.round(hospitals.reduce((n, h) => n + h.billing.outstanding, 0) * 100) / 100,
      noSubscription: hospitals.filter((h) => !h.billing.subscription).length,
      blockedByBilling: hospitals.filter((h) => h.blockedCode === "SUBSCRIPTION_EXPIRED").length,
    },
    renewals,
    hospitals,
  };
}

export async function overview() {
  const board = await billingBoard(RENEWAL_WINDOW_DAYS);
  const ai = await aiUsageReport(undefined);
  const hs = board.hospitals;
  return {
    hospitals: { total: hs.length, active: hs.filter((h) => !h.blocked).length, disabled: hs.filter((h) => h.blockedCode === "HOSPITAL_DISABLED").length, blockedByBilling: board.totals.blockedByBilling },
    billing: { ...board.totals, expiringSoon: board.renewals.length },
    renewals: board.renewals.slice(0, 8),
    ai: { month: ai.month, ...ai.totals, top: ai.hospitals.slice(0, 5).map((h) => ({ hospitalId: h.hospitalId, hospitalName: h.hospitalName, tokens: h.tokens, costInr: h.costInr })) },
  };
}
