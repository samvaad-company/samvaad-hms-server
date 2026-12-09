import { rootRoute } from "@/http/root";
import { noContent } from "@/http/response";
import { signOutEverywhere } from "@/services/root-auth-service";
import { clearRootCookie } from "@/auth/root-session";

export const POST = rootRoute(async (_req, _ctx, root) => {
  await signOutEverywhere(root);
  const res = noContent();
  clearRootCookie(res);
  return res;
});
