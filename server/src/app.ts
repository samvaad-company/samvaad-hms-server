/**
 * The Hono application: auth gate + every route under `src/routes`.
 *
 * Route files keep the familiar layout — `routes/patients/[id]/route.ts` serves
 * `/api/patients/:id` and exports one function per HTTP method — so adding an
 * endpoint is just adding a file. They are discovered at startup (see
 * `load-routes.ts`); nothing needs registering by hand.
 */
import { Hono } from "hono";
import { verifyToken } from "@/auth/session";
import { getConfig } from "@/config/env";
import { readCookie, runWithRequest } from "@/http/request-context";
import { loadRoutes, MOBILE_ROUTES_DIR, type LoadedRoute } from "@/load-routes";
import { existsSync } from "node:fs";
import { hospitalAccess } from "@/auth/tenant-gate";
import { moduleForApiSegment } from "@shared/types/modules";

/** Paths that never require a staff session. */
const PUBLIC_API = new Set(["/api/auth/login", "/api/health", "/api/razorpay/webhook", "/api/whatsapp/webhook"]);
/**
 * Routes that do their own authentication instead of using a staff session:
 *  - /api/portal/*  — the patient portal's server, with a shared key
 *  - /api/public/*  — the HMS patient booking page, with a signed link token
 *  - /api/root/*    — the root-admin panel, with its own sign-in and cookie (auth/root-session.ts); a staff session means nothing there
 */
const PUBLIC_API_PREFIXES = ["/api/portal/", "/api/public/", "/api/root/"];

function isPublic(pathname: string): boolean {
  return PUBLIC_API.has(pathname) || PUBLIC_API_PREFIXES.some((p) => pathname.startsWith(p));
}

const json = (status: number, code: string, message: string) =>
  Response.json({ error: { code, message } }, { status });

export async function createApp(): Promise<{ app: Hono; routes: LoadedRoute[] }> {
  const app = new Hono();
  const routes = await loadRoutes();
  // The patient mobile app: /m/api/*. These routes sign patients in with their own token (see mobile/gateway.ts), so the staff session gate above does not apply.
  if (existsSync(MOBILE_ROUTES_DIR)) routes.push(...(await loadRoutes(MOBILE_ROUTES_DIR, "/m/api")));

  // Defence in depth: a request with no valid session is turned away before any
  // handler runs. Handlers still enforce RBAC themselves.
  app.use("/api/*", async (c, next) => {
    if (c.req.method === "OPTIONS" || isPublic(c.req.path)) return next();
    const token = await runWithRequest(c.req.raw, () => readCookie(getConfig().sessionCookieName));
    const session = await verifyToken(token);
    if (!session) return json(401, "UNAUTHORIZED", "Authentication required");
    // A hospital the root admin has disabled (or whose subscription is blocked) is refused here, whatever the route, and a module
    // switched off for the hospital refuses its routes. Platform Admin accounts belong to the platform, not to a tenant.
    if (session.hospitalId != null && session.role !== "Platform Admin" && c.req.path !== "/api/auth/logout") {
      const access = await hospitalAccess(session.hospitalId);
      if (!access.open) return json(403, access.code ?? "HOSPITAL_DISABLED", access.message ?? "This hospital's access has been disabled.");
      const mod = moduleForApiSegment(c.req.path.split("/")[2] ?? "");
      if (mod && access.modules[mod.key] === false) {
        return json(403, "MODULE_DISABLED", `${mod.label} is not enabled for your hospital. Please contact Samvaad support to add it.`);
      }
    }
    return next();
  });

  for (const route of routes) {
    app.all(route.pattern, (c) => {
      const method = c.req.method === "HEAD" ? "GET" : c.req.method;
      const handler = route.handlers[method as keyof typeof route.handlers];
      if (!handler) {
        return new Response(null, { status: 405, headers: { Allow: Object.keys(route.handlers).join(", ") } });
      }
      const params = Promise.resolve(c.req.param());
      return runWithRequest(c.req.raw, async () => {
        const res = await handler(c.req.raw, { params });
        return res;
      });
    });
  }

  app.notFound((c) => json(404, "NOT_FOUND", `No route for ${c.req.method} ${c.req.path}`));
  return { app, routes };
}
