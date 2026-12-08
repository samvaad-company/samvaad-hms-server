/**
 * Mints a Firebase custom auth token for the signed-in session. The frontend
 * exchanges this for a Firebase sign-in via signInWithCustomToken(), which is
 * what lets Storage Security Rules see request.auth.token.canUploadReports —
 * a claim only this server can set, since minting requires the Admin SDK's
 * service-account credentials. Only roles that upload reports get one: the
 * browser uses Firebase for nothing else.
 */
import { withRoute } from "@/http/handler";
import { ok } from "@/http/response";
import { AppError, ForbiddenError } from "@/lib/errors";
import { requireSession } from "@/auth/server";
import { canUploadReports, mintStorageToken } from "@/services/firebase-admin";

export const POST = withRoute(async () => {
  const session = await requireSession();
  if (!canUploadReports(session.role)) {
    throw new ForbiddenError("Only lab/radiology report handlers can upload reports");
  }
  const token = await mintStorageToken(session);
  if (!token) {
    throw new AppError(503, "INTERNAL", "Firebase Storage is not configured on this server.");
  }
  return ok({ token });
});
