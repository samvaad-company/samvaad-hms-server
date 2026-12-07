import { withRoute } from "@/http/handler";
import { ok } from "@/http/response";
import { requireOtSheets } from "@/auth/ot-sheets-access";
import { otFileOptions } from "@/services/ot-files-service";

export const GET = withRoute(async () => ok(await otFileOptions(await requireOtSheets("read"))));
