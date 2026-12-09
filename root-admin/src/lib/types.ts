export type SubState = "none" | "active" | "expiring" | "expired" | "blocked" | "lapsed";
export type PayStatus = "none" | "paid" | "pending" | "overdue";

export interface Subscription { plan: string; cycle: string; amount: number; expiresOn: string; graceDays: number; enforce: boolean; notes: string; state: SubState; daysLeft: number | null; blockOn: string | null }
export interface HospitalBilling { subscription: Subscription | null; paymentStatus: PayStatus; outstanding: number; openInvoices: number; overdueInvoices: number; lastPaymentOn: string | null; renewalDue: boolean }
export interface Hospital {
  id: number; code: string; name: string; city: string; state: string; phone: string; email: string;
  status: string; blocked: boolean; blockedReason: string | null; blockedCode: string | null; disabledReason: string; disabledAt: string | null;
  users: number; modulesEnabled: number; modulesTotal: number; billing: HospitalBilling;
}
export interface ModuleState { key: string; label: string; description: string; group: string; enabled: boolean }
export interface Invoice { id: number; billNumber: string; period: string; amount: number; gst: number; total: number; paid: number; balance: number; status: "Paid" | "Pending" | "Overdue"; issuedDate: string; dueDate: string; notes: string }
export interface Payment { id: number; billId: number | null; billNumber: string; kind: string; amount: number; paidOn: string; method: string; reference: string; periodFrom: string; periodTo: string; recordedBy: string }
export interface AiLine { key: string; label: string; calls: number; tokens: number; costInr: number; budgetInr: number | null; capped: boolean }
export interface AiHospital { hospitalId: number; hospitalName: string; status: string; calls: number; tokens: number; costInr: number; lines: AiLine[] }
export interface AiReport { month: string; months: string[]; totals: { calls: number; tokens: number; costInr: number; hospitalsUsingAi: number }; hospitals: AiHospital[] }
export interface HospitalDetail { hospital: Hospital; modules: ModuleState[]; invoices: Invoice[]; payments: Payment[]; ai: { current: AiHospital | null; trend: { month: string; tokens: number; costInr: number }[] } }
export interface BillingBoard {
  today: string; windowDays: number;
  totals: { hospitals: number; paid: number; pending: number; overdue: number; noInvoices: number; outstanding: number; noSubscription: number; blockedByBilling: number };
  renewals: Hospital[]; hospitals: Hospital[];
}
export interface Overview {
  hospitals: { total: number; active: number; disabled: number; blockedByBilling: number };
  billing: BillingBoard["totals"] & { expiringSoon: number };
  renewals: Hospital[];
  ai: { month: string; calls: number; tokens: number; costInr: number; hospitalsUsingAi: number; top: { hospitalId: number; hospitalName: string; tokens: number; costInr: number }[] };
}
export interface Admin { id: number; name: string; email: string; twoStep: boolean; lastLoginAt: string | null }
export interface AuditRow { id: number; at: string; who: string; action: string; entity: string; entityId: string; hospitalId: number | null; meta: Record<string, unknown> }
