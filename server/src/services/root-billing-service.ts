/**
 * What each hospital owes and has paid for Samvaad HMS, and when its subscription runs out — for the root-admin panel.
 *
 * Money side: invoices are the existing `platform_bills` rows (an invoice is Paid once the payments recorded against it add up to its
 * total; one that is unpaid after its due date reads Overdue). Time side: one `hospital_subscriptions` row per hospital holds the plan,
 * the price per cycle, the expiry date and the grace days; recording a renewal extends it. Whether a hospital past expiry + grace is
 * blocked automatically is each subscription's `enforce` switch (tenant-gate.ts does the blocking, on the same dates).
 */
import { hospitalSubscriptionsRepo, hospitalPaymentsRepo, platformBillsRepo, hospitalsRepo } from "@/repositories";
import { type HospitalPaymentRow, type HospitalSubscriptionRow, type PlatformBillRow } from "@/db/tables";
import { type RootSession, rootActor } from "@/auth/root-session";
import { forgetHospitalStatus } from "@/auth/tenant-gate";
import { audit } from "@/services/audit";
import { computeBillTotals, nextCode } from "@/services/helpers";
import { localDate } from "@/lib/clock";
import { BadRequestError, NotFoundError } from "@/lib/errors";
import { validate } from "@/lib/validation";
import { addDays, addMonths, CYCLE_MONTHS, isYmd, subscriptionState, RENEWAL_WINDOW_DAYS, type SubscriptionState } from "@/lib/subscription-state";

export const CYCLES = Object.keys(CYCLE_MONTHS);
export const PAYMENT_METHODS = ["Bank transfer", "UPI", "Cheque", "Cash", "Card", "Other"] as const;
const money = (n: number) => Math.round(n * 100) / 100;
const ymdOf = (v: string): string => (isYmd(v) ? v : Number.isFinite(Date.parse(v)) ? localDate(new Date(v)) : "");

export type PaymentStatus = "none" | "paid" | "pending" | "overdue";

export interface InvoiceDTO { id: number; billNumber: string; period: string; amount: number; gst: number; total: number; paid: number; balance: number; status: "Paid" | "Pending" | "Overdue"; issuedDate: string; dueDate: string; notes: string }
export interface PaymentDTO { id: number; billId: number | null; billNumber: string; kind: string; amount: number; paidOn: string; method: string; reference: string; periodFrom: string; periodTo: string; recordedBy: string }
export interface SubscriptionDTO { plan: string; cycle: string; amount: number; expiresOn: string; graceDays: number; enforce: boolean; notes: string; state: SubscriptionState; daysLeft: number | null; blockOn: string | null }
export interface HospitalBillingDTO { subscription: SubscriptionDTO | null; paymentStatus: PaymentStatus; outstanding: number; openInvoices: number; overdueInvoices: number; lastPaymentOn: string | null; renewalDue: boolean }

export function toSubscriptionDTO(row: HospitalSubscriptionRow | null | undefined, today = localDate()): SubscriptionDTO | null {
  if (!row) return null;
  const s = subscriptionState(row, today);
  return { plan: row.plan, cycle: row.cycle, amount: row.amount, expiresOn: row.expires_on, graceDays: row.grace_days, enforce: row.enforce, notes: row.notes, state: s.state, daysLeft: s.daysLeft, blockOn: s.blockOn };
}

/** Everything the billing views need, read once: every hospital's subscription, invoices and payments. */
export interface BillingIndex { subs: Map<number, HospitalSubscriptionRow>; bills: Map<number, PlatformBillRow[]>; payments: Map<number, HospitalPaymentRow[]> }
export async function loadBillingIndex(hospitalId?: number): Promise<BillingIndex> {
  const filters = hospitalId != null ? [{ column: "hospital_id", op: "eq" as const, value: hospitalId }] : undefined;
  const [subs, bills, payments] = await Promise.all([
    hospitalSubscriptionsRepo.listRows({ unpaged: true, filters }),
    platformBillsRepo.listRows({ unpaged: true, filters }),
    hospitalPaymentsRepo.listRows({ unpaged: true, filters }),
  ]);
  const group = <T extends { hospital_id: number }>(rows: T[]): Map<number, T[]> => {
    const m = new Map<number, T[]>();
    for (const r of rows) { const list = m.get(r.hospital_id); if (list) list.push(r); else m.set(r.hospital_id, [r]); }
    return m;
  };
  return { subs: new Map(subs.rows.map((s) => [s.hospital_id, s])), bills: group(bills.rows), payments: group(payments.rows) };
}

function paidByBill(payments: HospitalPaymentRow[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const p of payments) if (p.bill_id != null) m.set(p.bill_id, money((m.get(p.bill_id) ?? 0) + p.amount));
  return m;
}

export function invoicesOf(bills: PlatformBillRow[], payments: HospitalPaymentRow[], today = localDate()): InvoiceDTO[] {
  const paid = paidByBill(payments);
  return [...bills].sort((a, b) => b.id - a.id).map((b) => {
    const p = b.status === "Paid" ? Math.max(paid.get(b.id) ?? 0, b.total) : paid.get(b.id) ?? 0;
    const balance = money(Math.max(0, b.total - p));
    const due = ymdOf(b.due_date);
    const status = balance <= 0 ? "Paid" : due && due < today ? "Overdue" : "Pending";
    return { id: b.id, billNumber: b.bill_number, period: b.period, amount: b.amount, gst: b.gst, total: b.total, paid: p, balance, status, issuedDate: ymdOf(b.issued_date) || b.issued_date, dueDate: due || b.due_date, notes: b.notes };
  });
}

export const paymentsOf = (rows: HospitalPaymentRow[]): PaymentDTO[] =>
  [...rows].sort((a, b) => b.id - a.id).map((p) => ({ id: p.id, billId: p.bill_id, billNumber: p.bill_number, kind: p.kind, amount: p.amount, paidOn: p.paid_on, method: p.method, reference: p.reference, periodFrom: p.period_from, periodTo: p.period_to, recordedBy: p.recorded_by }));

export function billingFor(hospitalId: number, idx: BillingIndex, today = localDate()): HospitalBillingDTO {
  const subscription = toSubscriptionDTO(idx.subs.get(hospitalId), today);
  const invoices = invoicesOf(idx.bills.get(hospitalId) ?? [], idx.payments.get(hospitalId) ?? [], today);
  const open = invoices.filter((i) => i.status !== "Paid");
  const overdue = open.filter((i) => i.status === "Overdue");
  const paymentStatus: PaymentStatus = overdue.length ? "overdue" : open.length ? "pending" : invoices.length ? "paid" : "none";
  const last = [...(idx.payments.get(hospitalId) ?? [])].sort((a, b) => (b.paid_on > a.paid_on ? 1 : -1))[0];
  const renewalDue = !!subscription && ["expiring", "expired", "blocked", "lapsed"].includes(subscription.state);
  return { subscription, paymentStatus, outstanding: money(open.reduce((n, i) => n + i.balance, 0)), openInvoices: open.length, overdueInvoices: overdue.length, lastPaymentOn: last?.paid_on ?? null, renewalDue };
}

async function requireHospital(id: number) {
  const h = await hospitalsRepo.getRow(id);
  if (!h) throw new NotFoundError("Hospital");
  return h;
}

// ── Subscription ─────────────────────────────────────────────────────────────

const subSchema = {
  plan: { type: "string", required: true, min: 1, max: 60 },
  cycle: { type: "enum", required: true, values: CYCLES },
  amount: { type: "number", required: true, min: 0, max: 100_000_000 },
  expiresOn: { type: "string", required: true, pattern: /^\d{4}-\d{2}-\d{2}$/ },
  graceDays: { type: "number", required: false, min: 0, max: 90, default: 7 },
  enforce: { type: "boolean", required: false, default: true },
  notes: { type: "string", required: false, max: 400, default: "" },
} as const;

export async function saveSubscription(hospitalId: number, input: unknown, root: RootSession): Promise<SubscriptionDTO> {
  await requireHospital(hospitalId);
  const d = validate(subSchema, input);
  if (!isYmd(d.expiresOn)) throw new BadRequestError("Expiry date must be a real date (YYYY-MM-DD).");
  const values = { hospital_id: hospitalId, plan: d.plan, cycle: d.cycle, amount: d.amount, expires_on: d.expiresOn, grace_days: Math.floor(d.graceDays), enforce: d.enforce, notes: d.notes ?? "" };
  const existing = await hospitalSubscriptionsRepo.findRow([{ column: "hospital_id", op: "eq", value: hospitalId }]);
  const row = (existing ? await hospitalSubscriptionsRepo.update(existing.id, values) : await hospitalSubscriptionsRepo.create(values)) as HospitalSubscriptionRow;
  forgetHospitalStatus(hospitalId);
  await audit(rootActor(root, hospitalId), existing ? "update" : "create", "root:subscription", hospitalId, { before: existing ? { plan: existing.plan, expiresOn: existing.expires_on, graceDays: existing.grace_days, enforce: existing.enforce, amount: existing.amount } : null, after: { plan: d.plan, cycle: d.cycle, amount: d.amount, expiresOn: d.expiresOn, graceDays: values.grace_days, enforce: d.enforce } });
  return toSubscriptionDTO(row)!;
}

// ── Invoices and payments ────────────────────────────────────────────────────

const invoiceSchema = {
  period: { type: "string", required: true, min: 2, max: 60 },
  amount: { type: "number", required: true, min: 1, max: 100_000_000 },
  dueDate: { type: "string", required: true, pattern: /^\d{4}-\d{2}-\d{2}$/ },
  notes: { type: "string", required: false, max: 400, default: "" },
} as const;

async function createInvoice(hospitalId: number, hospitalName: string, o: { period: string; amount: number; dueDate: string; notes: string }): Promise<PlatformBillRow> {
  if (!isYmd(o.dueDate)) throw new BadRequestError("Due date must be a real date (YYYY-MM-DD).");
  const { rows } = await platformBillsRepo.listRows({ unpaged: true });
  const { gst, total } = computeBillTotals(o.amount, 0, "Subscription");
  return (await platformBillsRepo.create({ bill_number: nextCode(rows.map((r) => r.bill_number), "PB-", 5), hospital_id: hospitalId, hospital_name: hospitalName, period: o.period, amount: o.amount, gst, total, status: "Pending", issued_date: localDate(), due_date: o.dueDate, notes: o.notes })) as PlatformBillRow;
}

export async function addInvoice(hospitalId: number, input: unknown, root: RootSession): Promise<InvoiceDTO> {
  const h = await requireHospital(hospitalId);
  const d = validate(invoiceSchema, input);
  const bill = await createInvoice(hospitalId, h.name, { period: d.period, amount: d.amount, dueDate: d.dueDate, notes: d.notes ?? "" });
  await audit(rootActor(root, hospitalId), "create", "root:invoice", bill.id, { billNumber: bill.bill_number, total: bill.total, dueDate: d.dueDate });
  return invoicesOf([bill], [])[0];
}

const paymentSchema = {
  billId: { type: "number", required: false },
  amount: { type: "number", required: true, min: 0.01, max: 100_000_000 },
  paidOn: { type: "string", required: false, pattern: /^\d{4}-\d{2}-\d{2}$/ },
  method: { type: "enum", required: true, values: PAYMENT_METHODS },
  reference: { type: "string", required: false, max: 120, default: "" },
} as const;

/** Writes the payment row, and marks the invoice Paid once what has been paid against it covers its total. */
async function writePayment(hospitalId: number, root: RootSession, o: { billId: number | null; amount: number; paidOn: string; method: string; reference: string; kind: string; periodFrom?: string; periodTo?: string }): Promise<HospitalPaymentRow> {
  let bill: PlatformBillRow | null = null;
  if (o.billId != null) {
    bill = (await platformBillsRepo.getRow(o.billId)) as PlatformBillRow | null;
    if (!bill || bill.hospital_id !== hospitalId) throw new NotFoundError("Invoice");
  }
  const pay = (await hospitalPaymentsRepo.create({ hospital_id: hospitalId, bill_id: bill?.id ?? null, bill_number: bill?.bill_number ?? "", kind: o.kind, amount: money(o.amount), paid_on: o.paidOn, method: o.method, reference: o.reference, period_from: o.periodFrom ?? "", period_to: o.periodTo ?? "", recorded_by: root.email })) as HospitalPaymentRow;
  if (bill) {
    const { rows } = await hospitalPaymentsRepo.listRows({ unpaged: true, filters: [{ column: "bill_id", op: "eq", value: bill.id }] });
    const paid = money(rows.reduce((n, r) => n + r.amount, 0));
    const status = paid >= bill.total ? "Paid" : bill.status;
    if (status !== bill.status) await platformBillsRepo.update(bill.id, { status });
  }
  return pay;
}

export async function recordPayment(hospitalId: number, input: unknown, root: RootSession): Promise<{ payment: PaymentDTO; invoice: InvoiceDTO | null }> {
  await requireHospital(hospitalId);
  const d = validate(paymentSchema, input);
  const paidOn = d.paidOn ?? localDate();
  if (!isYmd(paidOn) || paidOn > localDate()) throw new BadRequestError("The payment date must be a real date that is not in the future.");
  if (d.billId != null) {
    const idx = await loadBillingIndex(hospitalId);
    const inv = invoicesOf(idx.bills.get(hospitalId) ?? [], idx.payments.get(hospitalId) ?? []).find((i) => i.id === d.billId);
    if (!inv) throw new NotFoundError("Invoice");
    if (inv.status === "Paid") throw new BadRequestError("That invoice is already paid.");
    if (d.amount > inv.balance + 0.005) throw new BadRequestError(`That is more than the ₹${inv.balance.toLocaleString("en-IN")} still owed on ${inv.billNumber}.`);
  }
  const pay = await writePayment(hospitalId, root, { billId: d.billId ?? null, amount: d.amount, paidOn, method: d.method, reference: d.reference ?? "", kind: "payment" });
  await audit(rootActor(root, hospitalId), "record-payment", "root:payment", pay.id, { amount: pay.amount, billNumber: pay.bill_number, method: d.method, reference: d.reference ?? "" });
  const idx = await loadBillingIndex(hospitalId);
  const invoice = d.billId != null ? invoicesOf(idx.bills.get(hospitalId) ?? [], idx.payments.get(hospitalId) ?? []).find((i) => i.id === d.billId) ?? null : null;
  return { payment: paymentsOf([pay])[0], invoice };
}

// ── Renewal ──────────────────────────────────────────────────────────────────

const renewSchema = {
  cycle: { type: "enum", required: false, values: CYCLES },
  amount: { type: "number", required: false, min: 0, max: 100_000_000 },
  paidNow: { type: "boolean", required: false, default: false },
  method: { type: "enum", required: false, values: PAYMENT_METHODS },
  reference: { type: "string", required: false, max: 120, default: "" },
  paidOn: { type: "string", required: false, pattern: /^\d{4}-\d{2}-\d{2}$/ },
  dueDays: { type: "number", required: false, min: 0, max: 90, default: 15 },
} as const;

/**
 * Renews a subscription: an invoice for the next period (and, when it has been paid, the payment against it) and a new expiry date.
 * The new period starts the day after the current expiry, or today when the subscription has already lapsed.
 */
export async function renewSubscription(hospitalId: number, input: unknown, root: RootSession) {
  const h = await requireHospital(hospitalId);
  const d = validate(renewSchema, input);
  const sub = await hospitalSubscriptionsRepo.findRow([{ column: "hospital_id", op: "eq", value: hospitalId }]);
  if (!sub) throw new BadRequestError("Set up the subscription (plan, price and expiry) before renewing.");
  const today = localDate();
  const cycle = d.cycle ?? sub.cycle;
  const amount = d.amount ?? sub.amount;
  if (amount <= 0) throw new BadRequestError("Enter the amount for this renewal.");
  if (d.paidNow && !d.method) throw new BadRequestError("Say how it was paid (method) to record the payment.");
  const from = sub.expires_on >= today ? addDays(sub.expires_on, 1) : today;
  const to = addDays(addMonths(from, CYCLE_MONTHS[cycle]), -1);
  const bill = await createInvoice(hospitalId, h.name, { period: `${from} to ${to}`, amount, dueDate: addDays(today, Math.floor(d.dueDays)), notes: `${sub.plan} renewal (${cycle})` });
  let payment: HospitalPaymentRow | null = null;
  if (d.paidNow) payment = await writePayment(hospitalId, root, { billId: bill.id, amount: bill.total, paidOn: d.paidOn && isYmd(d.paidOn) && d.paidOn <= today ? d.paidOn : today, method: d.method!, reference: d.reference ?? "", kind: "renewal", periodFrom: from, periodTo: to });
  const row = (await hospitalSubscriptionsRepo.update(sub.id, { expires_on: to, cycle, amount })) as HospitalSubscriptionRow;
  forgetHospitalStatus(hospitalId);
  await audit(rootActor(root, hospitalId), "renew", "root:subscription", hospitalId, { from, to, cycle, amount, billNumber: bill.bill_number, paid: !!payment, previousExpiry: sub.expires_on });
  const idx = await loadBillingIndex(hospitalId);
  return { subscription: toSubscriptionDTO(row)!, invoice: invoicesOf(idx.bills.get(hospitalId) ?? [], idx.payments.get(hospitalId) ?? []).find((i) => i.id === bill.id)!, payment: payment ? paymentsOf([payment])[0] : null };
}

export { RENEWAL_WINDOW_DAYS };
