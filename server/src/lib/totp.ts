/**
 * Time-based one-time passwords (RFC 6238: HMAC-SHA1, 6 digits, 30 s) for the root admin's second sign-in step, with no outside
 * package. Works with any authenticator app (Google Authenticator, Microsoft Authenticator, Authy, 1Password...).
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const STEP_SECONDS = 30;

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0, value = 0, out = "";
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) { out += ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text: string): Buffer {
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const ch of text.replace(/[\s=-]/g, "").toUpperCase()) {
    const i = ALPHABET.indexOf(ch);
    if (i < 0) throw new Error("not base32");
    value = (value << 5) | i;
    bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

export const newTotpSecret = (): string => base32Encode(randomBytes(20));

export function totpAt(secret: string, atMs: number): string {
  const counter = Math.floor(atMs / 1000 / STEP_SECONDS);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac("sha1", base32Decode(secret)).update(msg).digest();
  const off = h[h.length - 1] & 15;
  const code = ((h[off] & 0x7f) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3];
  return String(code % 1_000_000).padStart(6, "0");
}

/** True when `code` is the current code or one step either side (a little clock drift). */
export function verifyTotp(secret: string, code: string, nowMs = Date.now()): boolean {
  const given = String(code ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(given) || !secret) return false;
  let ok = false;
  for (const drift of [-1, 0, 1]) {
    const want = Buffer.from(totpAt(secret, nowMs + drift * STEP_SECONDS * 1000));
    if (timingSafeEqual(want, Buffer.from(given))) ok = true;
  }
  return ok;
}

export const otpauthUri = (secret: string, account: string, issuer = "Samvaad HMS Root"): string =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=${STEP_SECONDS}`;
