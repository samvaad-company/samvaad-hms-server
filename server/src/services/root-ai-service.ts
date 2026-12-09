/**
 * AI token use and cost, hospital by hospital, for the root-admin panel. It reads the same two ledgers the hospital's own cost view
 * uses (`ai_token_usage` for KAYA chat, `ai_feature_usage` for the scribe, prescription review, WhatsApp bot and scanned-report
 * reading) and prices them with the same function and each hospital's own Gemini rates (ai-budget-service.ts), so a hospital's figure
 * here matches what its own admin sees.
 */
import { aiFeatureUsageRepo, aiTokenUsageRepo, hospitalsRepo } from "@/repositories";
import type { AiFeatureUsageRow, AiTokenUsageRow, HospitalRow } from "@/db/tables";
import { BUDGET_KEY, FEATURE_LABEL, costInr, type AiFeature } from "@/services/ai-budget-service";
import { hospitalConfig } from "@/services/setup-service";
import { localDate } from "@/lib/clock";
import { BadRequestError } from "@/lib/errors";

const num = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const money = (n: number) => Math.round(n * 100) / 100;
const FEATURES: AiFeature[] = ["scribe", "rx_review", "whatsapp_bot", "report_text"];

export interface AiLineDTO { key: string; label: string; calls: number; tokens: number; costInr: number; budgetInr: number | null; capped: boolean }
export interface AiHospitalDTO { hospitalId: number; hospitalName: string; status: string; calls: number; tokens: number; costInr: number; lines: AiLineDTO[] }
export interface AiUsageReportDTO {
  month: string;
  months: string[];
  totals: { calls: number; tokens: number; costInr: number; hospitalsUsingAi: number };
  hospitals: AiHospitalDTO[];
}

export const currentMonth = (): string => localDate().slice(0, 7);
export function parseMonth(raw: unknown): string {
  if (raw == null || raw === "") return currentMonth();
  if (typeof raw !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(raw)) throw new BadRequestError("Month must look like 2026-07.");
  return raw;
}
/** The last `n` months, newest first, ending at the current one. */
export function lastMonths(n: number, from = currentMonth()): string[] {
  const [y, m] = from.split("-").map(Number);
  return Array.from({ length: n }, (_, i) => { const t = y * 12 + (m - 1) - i; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`; });
}

async function rowsFor(months: string[], hospitalId?: number) {
  const base = hospitalId != null ? [{ column: "hospital_id", op: "eq" as const, value: hospitalId }] : [];
  const filters = [...base, { column: "month", op: "in" as const, value: months }];
  const [chat, feat] = await Promise.all([
    aiTokenUsageRepo.listRows({ unpaged: true, filters } as never),
    aiFeatureUsageRepo.listRows({ unpaged: true, filters } as never),
  ]);
  return { chat: chat.rows as AiTokenUsageRow[], feat: feat.rows as AiFeatureUsageRow[] };
}

/** One month, every hospital (or just `hospitalId`). Hospitals with no AI use that month are listed with zeros so the page is a full roll-call. */
export async function aiUsageReport(rawMonth: unknown, hospitalId?: number): Promise<AiUsageReportDTO> {
  const month = parseMonth(rawMonth);
  const [{ chat, feat }, hospitalRows] = await Promise.all([rowsFor([month], hospitalId), hospitalsRepo.listRows({ unpaged: true })]);
  const hospitals = (hospitalRows.rows as HospitalRow[]).filter((h) => hospitalId == null || h.id === hospitalId);
  const out: AiHospitalDTO[] = [];
  for (const h of hospitals) {
    const cfg = await hospitalConfig("ai_budget", h.id);
    const mine = chat.filter((r) => r.hospital_id === h.id);
    const chatTokens = mine.reduce((n, r) => ({ prompt: n.prompt + num(r.prompt_tokens), output: n.output + num(r.output_tokens), audio: 0 }), { prompt: 0, output: 0, audio: 0 });
    const lines: AiLineDTO[] = [{ key: "chat", label: "KAYA chat", calls: mine.length, tokens: chatTokens.prompt + chatTokens.output, costInr: money(costInr(cfg, chatTokens)), budgetInr: null, capped: false }];
    for (const f of FEATURES) {
      const rows = feat.filter((r) => r.hospital_id === h.id && r.feature === f);
      const cost = money(rows.reduce((n, r) => n + num(r.cost_inr), 0));
      const budget = Math.max(0, num(cfg[BUDGET_KEY[f]]));
      lines.push({ key: f, label: FEATURE_LABEL[f], calls: rows.length, tokens: rows.reduce((n, r) => n + num(r.total_tokens), 0), costInr: cost, budgetInr: budget > 0 ? budget : null, capped: budget > 0 && cost >= budget });
    }
    out.push({ hospitalId: h.id, hospitalName: h.name, status: h.status, calls: lines.reduce((n, l) => n + l.calls, 0), tokens: lines.reduce((n, l) => n + l.tokens, 0), costInr: money(lines.reduce((n, l) => n + l.costInr, 0)), lines });
  }
  out.sort((a, b) => b.costInr - a.costInr || a.hospitalName.localeCompare(b.hospitalName));
  return {
    month, months: lastMonths(12),
    totals: { calls: out.reduce((n, h) => n + h.calls, 0), tokens: out.reduce((n, h) => n + h.tokens, 0), costInr: money(out.reduce((n, h) => n + h.costInr, 0)), hospitalsUsingAi: out.filter((h) => h.calls > 0).length },
    hospitals: out,
  };
}

/** Month-by-month tokens and cost for one hospital over the last six months (oldest first, for a chart). */
export async function aiTrend(hospitalId: number, months = 6): Promise<{ month: string; tokens: number; costInr: number }[]> {
  const list = lastMonths(months);
  const [{ chat, feat }, cfg] = await Promise.all([rowsFor(list, hospitalId), hospitalConfig("ai_budget", hospitalId)]);
  return list.reverse().map((m) => {
    const c = chat.filter((r) => r.month === m);
    const f = feat.filter((r) => r.month === m);
    const t = c.reduce((n, r) => ({ prompt: n.prompt + num(r.prompt_tokens), output: n.output + num(r.output_tokens), audio: 0 }), { prompt: 0, output: 0, audio: 0 });
    return { month: m, tokens: t.prompt + t.output + f.reduce((n, r) => n + num(r.total_tokens), 0), costInr: money(costInr(cfg, t) + f.reduce((n, r) => n + num(r.cost_inr), 0)) };
  });
}
