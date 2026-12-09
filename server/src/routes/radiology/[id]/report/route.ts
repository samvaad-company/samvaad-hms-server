import { actionRoute, parseId } from "@/http/crud";
import { readJson } from "@/http/query";
import { ok } from "@/http/response";
import {
  uploadRadiologyReport,
  getRadiologyReportFile,
} from "@/services/radiology-service";
import { readReportText } from "@/services/report-text-service";
import { logger } from "@/lib/logger";

/** Attach an uploaded report (PDF or picture) to a study. */
export const POST = actionRoute("radiology", "write", async (req, ctx, session) => {
  const { id } = await ctx.params;
  const body = await readJson(req);
  const test = await uploadRadiologyReport(parseId(id), body, session);
  // The report is saved whatever happens here: reading it into text is extra, and can be run again from the report.
  await readReportText("radiology", test.id, session).catch((err) => logger.warn("report.text.upload.failed", { kind: "radiology", id: test.id, error: String(err) }));
  return ok(test);
});

/** Fetch the uploaded report document for viewing / downloading. */
export const GET = actionRoute("radiology", "read", async (_req, ctx, session) => {
  const { id } = await ctx.params;
  return ok(await getRadiologyReportFile(parseId(id), session));
});
