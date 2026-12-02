/**
 * Sends the sign-in code by email through Unosend (https://docs.unosend.co).
 *   UNOSEND_API_KEY      the key (server only; never logged, never sent anywhere but Unosend)
 *   MOBILE_EMAIL_FROM    a sender on a domain verified in Unosend; default "Samvaad Care <no-reply@samvaadai.com>"
 *   MOBILE_EMAIL_MODE    empty or "unosend": send through Unosend. "dev": send nothing and return the code as `devOtp` (refused in production).
 * Without a key (and outside dev mode) asking for a code answers 503 (EMAIL_NOT_CONFIGURED) rather than pretend to send.
 *
 * Choices made for a one-time code: open and click tracking are switched off (no pixel, no rewritten links), the code is not in the subject
 * (subjects show on lock screens and in mail logs), the address and key are fixed to Unosend's host with redirects refused, and nothing about
 * the message (recipient, code, key, provider's text) is logged. A failed send is not retried here, so a patient never gets two codes; the app's
 * "Resend" does that.
 */
import { getConfig } from "@/config/env";
import { logger } from "@/lib/logger";

export type EmailMode = "unosend" | "dev" | null;
export type EmailSender = (to: string, subject: string, text: string, html: string) => Promise<void>;

const UNOSEND_URL = "https://api.unosend.co/emails";
const DEFAULT_FROM = "Samvaad Care <no-reply@samvaadai.com>";

let override: EmailSender | null = null;
/** Tests only: replace the real sender (nothing in the HTTP API or the environment can call this). */
export function setEmailSender(sender: EmailSender | null): void { override = sender; }

export function emailMode(): EmailMode {
  const mode = (process.env.MOBILE_EMAIL_MODE ?? "").trim().toLowerCase();
  if (override) return "unosend"; // a test sender stands in for a configured provider
  if (mode === "dev") return getConfig().isProduction ? null : "dev";
  if ((mode === "" || mode === "unosend") && process.env.UNOSEND_API_KEY?.trim()) return "unosend";
  return null;
}

const page = (code: string, minutes: number) => ({
  subject: "Your Samvaad Care sign-in code",
  text: `Your Samvaad Care sign-in code is ${code}.\nIt is valid for ${minutes} minutes. Never share it with anyone; our staff will never ask for it.\n\nIf you didn't ask for this, you can ignore this email.`,
  html: `<p>Your Samvaad Care sign-in code is:</p><p style="font-size:28px;letter-spacing:6px;font-weight:700">${code}</p><p>It is valid for ${minutes} minutes. Never share it with anyone; our staff will never ask for it.</p><p style="color:#666">If you didn't ask for this, you can ignore this email.</p>`,
});

async function sendWithUnosend(to: string, subject: string, text: string, html: string): Promise<void> {
  const from = process.env.MOBILE_EMAIL_FROM?.trim() || DEFAULT_FROM;
  let status = 0;
  try {
    const res = await fetch(UNOSEND_URL, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(10_000),
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.UNOSEND_API_KEY!.trim()}` },
      body: JSON.stringify({ from, to: [to], subject, text, html, priority: "high", tracking: { open: false, click: false } }),
    });
    status = res.status;
    const body = (await res.json().catch(() => null)) as { success?: boolean } | null;
    if (res.ok && body?.success !== false) return;
  } catch { /* network, timeout or redirect: reported below, without details that could carry the address */ }
  logger.error("mobile.email.send_failed", { provider: "unosend", status });
  throw new Error("send failed");
}

/** Sends the code. Returns true when it was sent, false in dev mode (the caller then returns the code to the app). Throws when sending fails. */
export async function sendCodeEmail(to: string, code: string, minutes: number): Promise<boolean> {
  const mode = emailMode();
  if (!mode) throw new Error("email not configured");
  if (mode === "dev") return false;
  const { subject, text, html } = page(code, minutes);
  await (override ?? sendWithUnosend)(to, subject, text, html);
  return true;
}
