/**
 * Authentication service: credential verification and session-user assembly.
 */
import { usersRepo } from "@/repositories";
import { computeHospitalAccess, hospitalAccess } from "@/auth/tenant-gate";
import { verifyPassword } from "@/auth/password";
import { permissionsFor } from "@/auth/rbac";
import { type Session } from "@/auth/session";
import { AccessDeniedError, UnauthorizedError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { displayDate, displayTime } from "@/services/helpers";
import { type SessionUserDTO } from "@shared/types/api";

export async function login(
  email: string,
  password: string,
): Promise<Session> {
  const user = await usersRepo.findRow([
    { column: "email", op: "eq", value: email.toLowerCase().trim() },
  ]);

  // Fall back to case-insensitive match if the store preserves case.
  const matched =
    user ??
    (await usersRepo.findRow([{ column: "email", op: "ilike", value: email.trim() }]));

  if (!matched) throw new UnauthorizedError("Invalid email or password");

  if (matched.status !== "Active") {
    throw new UnauthorizedError("This account is inactive");
  }

  // A hospital's own staff are locked out while their tenant is paused or
  // removed by a platform admin, even if their individual account is Active.
  // (or while its subscription is past expiry and set to block). Platform Admin accounts belong to the platform, not a tenant.
  if (matched.hospital_id != null && matched.role !== "Platform Admin") {
    const access = await computeHospitalAccess(matched.hospital_id);
    if (!access.open) throw new AccessDeniedError(access.code ?? "HOSPITAL_DISABLED", access.message ?? "This hospital's access has been disabled.");
  }

  const valid = await verifyPassword(password, matched.password_hash);
  if (!valid) throw new UnauthorizedError("Invalid email or password");

  // Fire-and-forget: this shouldn't add a round trip to the critical login path.
  usersRepo
    .update(matched.id, { last_login_at: `${displayDate()}, ${displayTime()}` })
    .catch((err) => logger.warn("auth.last_login_update_failed", { error: err instanceof Error ? err.message : String(err) }));

  return {
    userId: matched.id,
    name: matched.name,
    email: matched.email,
    role: matched.role,
    hospitalId: matched.hospital_id ?? null,
    radiologyCenterId: matched.radiology_center_id ?? null,
    labCenterId: matched.lab_center_id ?? null,
    doctorId: matched.doctor_id ?? null,
  };
}

/** The session user plus the modules switched off for the hospital, so the menu can hide them. */
export async function sessionUserWithModules(session: Session): Promise<SessionUserDTO> {
  const user = sessionUser(session);
  if (session.hospitalId == null || session.role === "Platform Admin") return user;
  const { modules } = await hospitalAccess(session.hospitalId).catch(() => ({ modules: {} as Record<string, boolean> }));
  return { ...user, disabledModules: Object.keys(modules).filter((k) => modules[k] === false) };
}

export function sessionUser(session: Session): SessionUserDTO {
  return {
    id: session.userId,
    name: session.name,
    email: session.email,
    role: session.role,
    hospitalId: session.hospitalId,
    radiologyCenterId: session.radiologyCenterId,
    labCenterId: session.labCenterId,
    doctorId: session.doctorId,
    permissions: permissionsFor(session.role, session.hospitalId),
  };
}
