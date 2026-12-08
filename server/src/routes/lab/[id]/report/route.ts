import { actionRoute, parseId } from "@/http/crud";
import { readJson } from "@/http/query";
import { ok } from "@/http/response";
import {
  uploadLabReport,
  getLabReportFile,
} from "@/services/lab-service";
import { readReportText } from "@/services/report-text-service";
import { logger } from "@/lib/logger";

/** Attach an uploaded report (PDF or picture) to a test. */
export const POST = actionRoute("lab", "write", async (req, ctx, session) => {
  const { id } = await ctx.params;
  const body = await readJson(req);
  const test = await uploadLabReport(parseId(id), body, session);
  // The report is saved whatever happens here: reading it into text is extra, and can be run again from the report.
  await readReportText("lab", test.id, session).catch((err) => logger.warn("report.text.upload.failed", { kind: "lab", id: test.id, error: String(err) }));
  return ok(test);
});

/** Fetch the uploaded report document for viewing / downloading. */
export const GET = actionRoute("lab", "read", async (_req, ctx, session) => {
  const { id } = await ctx.params;
  return ok(await getLabReportFile(parseId(id), session));
});
