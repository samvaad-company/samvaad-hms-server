import { withRoute } from "@/http/handler";
import { noContent } from "@/http/response";
import { clearRootCookie } from "@/auth/root-session";

export const POST = withRoute(async () => {
  const res = noContent();
  clearRootCookie(res);
  return res;
});
