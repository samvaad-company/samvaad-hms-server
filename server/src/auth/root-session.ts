/**
 * The root-admin panel's session. It is deliberately separate from the hospitals' staff session:
 *   - its own cookie (`samvaad_root_session`, SameSite=Strict, httpOnly), so a staff cookie is never read here and a root cookie is
 *     never read on staff routes;
 *   - its own signing purpose mixed with ROOT_SESSION_SECRET (required in production), so a token minted for one can never verify
 *     as the other even though both use the server's signing key;
 *   - every request re-reads the root admin, so disabling the account or bumping its `token_version` (password change, 2-step change,
 *     "sign out everywhere") ends every open session at once;
 *   - state-changing requests must carry `x-root-admin: 1`, which a cross-site form or image cannot add.
 */
import { currentRequest, readCookie } from "@/http/request-context";
import { type ApiResponse } from "@/http/web";
import { getConfig } from "@/config/env";
import { signPayload, verifyPayload } from "@/auth/session";
import { rootAdminsRepo } from "@/repositories";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors";
import { type Session } from "@/auth/session";
import { type RootAdminRow } from "@/db/tables";

export const ROOT_COOKIE = process.env.ROOT_SESSION_COOKIE_NAME ?? "samvaad_root_session";
const MAX_AGE = Number(process.env.ROOT_SESSION_MAX_AGE ?? 60 * 60 * 2); // 2 hours

export interface RootSession { rootId: number; name: string; email: string }

function purpose(): string {
  const secret = process.env.ROOT_SESSION_SECRET;
  if (!secret) {
    if (getConfig().isProduction) throw new Error("ROOT_SESSION_SECRET must be set in production");
    return "root-session:dev";
  }
  return `root-session:${secret}`;
}

export async function setRootCookie(res: ApiResponse, admin: Pick<RootAdminRow, "id" | "token_version">): Promise<void> {
  const { token } = await signPayload(purpose(), { rid: admin.id, v: admin.token_version }, MAX_AGE);
  res.cookies.set({ name: ROOT_COOKIE, value: token, httpOnly: true, sameSite: "strict", secure: getConfig().isProduction, path: "/", maxAge: MAX_AGE });
}

export function clearRootCookie(res: ApiResponse): void {
  res.cookies.set({ name: ROOT_COOKIE, value: "", httpOnly: true, sameSite: "strict", secure: getConfig().isProduction, path: "/", maxAge: 0 });
}

/** The signed-in root admin, or a 401. Re-checks the account on every call. */
export async function requireRoot(): Promise<RootSession> {
  const req = currentRequest();
  const payload = await verifyPayload<{ rid?: number; v?: number }>(purpose(), readCookie(ROOT_COOKIE));
  if (!payload || typeof payload.rid !== "number") throw new UnauthorizedError("Please sign in to the root admin panel.");
  const method = (req?.method ?? "GET").toUpperCase();
  if (!["GET", "HEAD", "OPTIONS"].includes(method) && req?.headers.get("x-root-admin") !== "1") {
    throw new ForbiddenError("Missing the root admin request header.");
  }
  const admin = await rootAdminsRepo.getRow(payload.rid);
  if (!admin || admin.status !== "Active" || admin.token_version !== payload.v) throw new UnauthorizedError("Your root admin session has ended. Please sign in again.");
  return { rootId: admin.id, name: admin.name, email: admin.email };
}

/**
 * The audit trail takes a hospital-style session; this is the root admin dressed as one. `hospitalId` is the hospital the change
 * is about (so it also appears in that hospital's own chain of entries), or null for platform-wide changes.
 */
export function rootActor(root: RootSession, hospitalId: number | null = null): Session {
  return { userId: root.rootId, name: `Root admin · ${root.name}`, email: root.email, role: "Root Admin", hospitalId, radiologyCenterId: null, labCenterId: null, doctorId: null };
}
