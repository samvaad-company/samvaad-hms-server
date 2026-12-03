import { withRoute } from "@/http/handler";
import { ok } from "@/http/response";
import { requirePermission } from "@/auth/server";
import { listDischargeSummaries } from "@/services/discharge-summary-service";

export const GET = withRoute(async () => ok(await listDischargeSummaries(await requirePermission("ipd", "read"))));
