/**
 * Who may open and fill OT sheets: the doctors and the helping staff. Nursing access or OT access both count, because
 * ward and theatre nurses don't have the theatre booking screen.
 */
import { requireSession } from "@/auth/server";
import { can, type Action } from "@/auth/rbac";
import { type Session } from "@/auth/session";
import { ForbiddenError } from "@/lib/errors";

export async function requireOtSheets(action: Action): Promise<Session> {
  const session = await requireSession();
  const allowed = (["nursing", "ot"] as const).some((r) => can(session.role, r, action, session.hospitalId));
  if (!allowed) throw new ForbiddenError(`Your role (${session.role}) cannot ${action === "read" ? "view" : "fill"} OT sheets.`);
  return session;
}
