/** Route wrapper for the root-admin panel: standard error handling plus a signed-in root admin (auth/root-session.ts). */
import { type ApiRequest } from "@/http/web";
import { type ApiResponse } from "@/http/web";
import { withRoute } from "@/http/handler";
import { requireRoot, type RootSession } from "@/auth/root-session";

export function rootRoute<Ctx extends { params: Promise<Record<string, string>> }>(
  handler: (req: ApiRequest, ctx: Ctx, root: RootSession) => Promise<ApiResponse> | ApiResponse,
) {
  return withRoute<Ctx>(async (req, ctx) => handler(req, ctx, await requireRoot()));
}
