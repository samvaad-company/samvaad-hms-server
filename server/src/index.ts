/**
 * Samvaad HMS API server.
 *
 *   npm run dev      # watch mode (http://localhost:4000)
 *   npm start
 *
 * The Next.js frontend proxies `/api/*` here (see `next.config.ts`), so the
 * browser still talks to a single origin and the session cookie just works.
 */
import { serve } from "@hono/node-server";
import { createApp } from "@/app";
import { logger } from "@/lib/logger";
import { checkGatewayConfig } from "@/services/payment-gateway";
import { startReconciler } from "@/services/teleconsult-payments";
import { startChangeWatcher } from "@/services/change-watcher";
import { bootstrapRootAdminFromEnv } from "@/services/root-auth-service";

const port = Number(process.env.PORT ?? 4000);
const { app, routes } = await createApp();

serve({ fetch: app.fetch, port }, (info) => {
  logger.info("server.listening", { port: info.port, routes: routes.length });
});

checkGatewayConfig();
// Safety net for payments: finds any the webhook and the patient's own confirmation both missed.
startReconciler();
// Cached dashboards follow the database itself, not only the changes this API records (MongoDB only; quietly skipped elsewhere).
void startChangeWatcher().catch((err) => logger.warn("db.change_watcher_failed", { error: err instanceof Error ? err.message : String(err) }));
// The first root admin for the root-admin panel, from ROOT_ADMIN_EMAIL / ROOT_ADMIN_PASSWORD (only when none exists yet).
void bootstrapRootAdminFromEnv().catch((err) => logger.warn("root-admin.bootstrap_failed", { error: err instanceof Error ? err.message : String(err) }));
