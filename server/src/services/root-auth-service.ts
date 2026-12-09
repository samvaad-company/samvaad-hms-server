/**
 * Root-admin accounts and sign-in. Accounts are created only from the environment (scripts/root-admin-create.ts reads
 * ROOT_ADMIN_EMAIL / ROOT_ADMIN_PASSWORD; nothing is seeded and no credential lives in the code). Sign-in is rate-limited like the staff
 * login (login-throttle.ts, keyed `root:<email>`), checks a scrypt hash with the same timing whether or not the email exists, and asks
 * for an authenticator code once two-step sign-in has been switched on for the account.
 */
import { rootAdminsRepo } from "@/repositories";
import { hashPassword, verifyPassword } from "@/auth/password";
import { signPayload, verifyPayload } from "@/auth/session";
import { rootActor, type RootSession } from "@/auth/root-session";
import { audit } from "@/services/audit";
import { AppError, BadRequestError, UnauthorizedError } from "@/lib/errors";
import { assertNotLocked, recordFailure, recordSuccess } from "@/lib/login-throttle";
import { newTotpSecret, otpauthUri, verifyTotp } from "@/lib/totp";
import { displayDate, displayTime } from "@/services/helpers";
import { logger } from "@/lib/logger";
import { type RootAdminRow } from "@/db/tables";

export const MIN_PASSWORD_LENGTH = 12;

export interface RootAdminDTO { id: number; name: string; email: string; twoStep: boolean; lastLoginAt: string | null }
export const toRootDTO = (r: RootAdminRow): RootAdminDTO => ({ id: r.id, name: r.name, email: r.email, twoStep: !!r.totp_secret, lastLoginAt: r.last_login_at });

const normEmail = (e: string) => e.trim().toLowerCase();
/** Checked against when the email is unknown, so a wrong email and a wrong password cost the same time. */
let dummyHash: Promise<string> | null = null;

export function assertStrongPassword(password: string): void {
  if (password.length < MIN_PASSWORD_LENGTH) throw new BadRequestError(`Use a password of at least ${MIN_PASSWORD_LENGTH} characters.`);
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password)) throw new BadRequestError("Use upper and lower case letters and a digit.");
}

/** Creates (or, with `reset`, re-keys) a root admin. Used by the create script; never reachable over HTTP. */
export async function createRootAdmin(o: { email: string; name: string; password: string; reset?: boolean }): Promise<RootAdminRow> {
  assertStrongPassword(o.password);
  const email = normEmail(o.email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new BadRequestError("That is not an email address.");
  const existing = await rootAdminsRepo.findRow([{ column: "email", op: "eq", value: email }]);
  const password_hash = await hashPassword(o.password);
  if (existing) {
    if (!o.reset) throw new AppError(409, "CONFLICT", "A root admin with that email already exists (use ROOT_ADMIN_RESET=true to set a new password).");
    const row = await rootAdminsRepo.update(existing.id, { password_hash, status: "Active", token_version: existing.token_version + 1 });
    await audit(rootActor({ rootId: existing.id, name: existing.name, email }), "reset-password", "root:admin", existing.id, { via: "script" });
    return row as RootAdminRow;
  }
  const row = (await rootAdminsRepo.create({ email, name: o.name.trim() || "Root admin", password_hash, status: "Active", totp_secret: "", token_version: 1, last_login_at: null })) as RootAdminRow;
  await audit(rootActor({ rootId: row.id, name: row.name, email }), "create", "root:admin", row.id, { via: "script" });
  return row;
}

export type RootLoginResult = { admin: RootAdminRow } | { twoStepRequired: true };

export async function rootLogin(input: { email: string; password: string; code?: string }, ip: string): Promise<RootLoginResult> {
  const email = normEmail(input.email);
  const key = `root:${email}`;
  await assertNotLocked(key, `root:${ip}`);
  const admin = await rootAdminsRepo.findRow([{ column: "email", op: "eq", value: email }]);
  dummyHash ??= hashPassword("not-a-real-password-0Aa");
  const passwordOk = await verifyPassword(input.password, admin?.password_hash ?? (await dummyHash));
  if (!admin || admin.status !== "Active" || !passwordOk) {
    await recordFailure(key, `root:${ip}`);
    throw new UnauthorizedError("Invalid email or password");
  }
  if (admin.totp_secret) {
    if (!input.code) return { twoStepRequired: true };
    if (!verifyTotp(admin.totp_secret, input.code)) {
      await recordFailure(key, `root:${ip}`);
      throw new UnauthorizedError("That code is not right. Check your authenticator app and try again.");
    }
  }
  await recordSuccess(key);
  await rootAdminsRepo.update(admin.id, { last_login_at: `${displayDate()}, ${displayTime()}` });
  await audit(rootActor({ rootId: admin.id, name: admin.name, email }), "login", "root:session", admin.id, { ip });
  return { admin };
}

export async function getRootAdmin(root: RootSession): Promise<RootAdminDTO> {
  const row = await rootAdminsRepo.getRow(root.rootId);
  if (!row) throw new UnauthorizedError();
  return toRootDTO(row);
}

export async function changeRootPassword(root: RootSession, current: string, next: string): Promise<RootAdminRow> {
  const row = await rootAdminsRepo.getRow(root.rootId);
  if (!row || !(await verifyPassword(current, row.password_hash))) throw new UnauthorizedError("The current password is not right.");
  assertStrongPassword(next);
  const updated = (await rootAdminsRepo.update(row.id, { password_hash: await hashPassword(next), token_version: row.token_version + 1 })) as RootAdminRow;
  await audit(rootActor(root), "change-password", "root:admin", row.id);
  return updated;
}

/** Step 1 of switching on two-step sign-in: a new secret, shown once; it only counts after `confirmTwoStep` proves the app has it. */
export async function beginTwoStep(root: RootSession): Promise<{ secret: string; otpauthUri: string; setupToken: string }> {
  const row = await rootAdminsRepo.getRow(root.rootId);
  if (!row) throw new UnauthorizedError();
  if (row.totp_secret) throw new BadRequestError("Two-step sign-in is already on. Turn it off first to set it up again.");
  const secret = newTotpSecret();
  // The secret travels in a signed, 10-minute token so setup does not depend on which API process answers the next request.
  const { token } = await signPayload("root-totp-setup", { rid: root.rootId, secret }, 10 * 60);
  return { secret, otpauthUri: otpauthUri(secret, row.email), setupToken: token };
}

export async function confirmTwoStep(root: RootSession, setupToken: string, code: string): Promise<RootAdminRow> {
  const p = await verifyPayload<{ rid?: number; secret?: string }>("root-totp-setup", setupToken);
  if (!p || p.rid !== root.rootId || !p.secret) throw new BadRequestError("Start the setup again; the secret expired.");
  if (!verifyTotp(p.secret, code)) throw new BadRequestError("That code is not right. Check your authenticator app and try again.");
  const row = await rootAdminsRepo.getRow(root.rootId);
  if (!row) throw new UnauthorizedError();
  const updated = (await rootAdminsRepo.update(row.id, { totp_secret: p.secret, token_version: row.token_version + 1 })) as RootAdminRow;
  await audit(rootActor(root), "enable-two-step", "root:admin", row.id);
  return updated;
}

export async function disableTwoStep(root: RootSession, password: string, code: string): Promise<RootAdminRow> {
  const row = await rootAdminsRepo.getRow(root.rootId);
  if (!row || !row.totp_secret) throw new BadRequestError("Two-step sign-in is not on.");
  if (!(await verifyPassword(password, row.password_hash)) || !verifyTotp(row.totp_secret, code)) throw new UnauthorizedError("The password or code is not right.");
  const updated = (await rootAdminsRepo.update(row.id, { totp_secret: "", token_version: row.token_version + 1 })) as RootAdminRow;
  await audit(rootActor(root), "disable-two-step", "root:admin", row.id);
  return updated;
}

/** Ends every open session of this admin (the cookie holds a version number that no longer matches). */
export async function signOutEverywhere(root: RootSession): Promise<RootAdminRow> {
  const row = await rootAdminsRepo.getRow(root.rootId);
  if (!row) throw new UnauthorizedError();
  const updated = (await rootAdminsRepo.update(row.id, { token_version: row.token_version + 1 })) as RootAdminRow;
  await audit(rootActor(root), "sign-out-everywhere", "root:session", row.id);
  return updated;
}

/**
 * On start-up, when ROOT_ADMIN_EMAIL and ROOT_ADMIN_PASSWORD are set and no root admin exists yet, creates the first one. It never
 * touches an existing account (to change a password use `npm run root:create` with ROOT_ADMIN_RESET=true), so leaving the variables
 * set is harmless — remove them from the host once the first admin exists.
 */
export async function bootstrapRootAdminFromEnv(): Promise<void> {
  const email = process.env.ROOT_ADMIN_EMAIL;
  const password = process.env.ROOT_ADMIN_PASSWORD;
  if (!email || !password) return;
  const { total } = await rootAdminsRepo.listRows({ page: 1, pageSize: 1 });
  if (total > 0) return;
  await createRootAdmin({ email, password, name: process.env.ROOT_ADMIN_NAME ?? "Root admin" });
  logger.info("root-admin.bootstrapped", { email: normEmail(email) });
}
