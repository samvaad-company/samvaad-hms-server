import { actionRoute, parseId } from "@/http/crud";
import { readJson } from "@/http/query";
import { ok } from "@/http/response";
import { getReportText, readReportText, saveReportText } from "@/services/report-text-service";

/** The report's text: checked text for anyone who may see the report, drafts for the people who check them. */
export const GET = actionRoute("radiology", "read", async (_req, ctx, session) => {
  return ok(await getReportText("radiology", parseId((await ctx.params).id), session));
});

/** Read the attached file into text again. */
export const POST = actionRoute("radiology", "write", async (_req, ctx, session) => {
  return ok(await readReportText("radiology", parseId((await ctx.params).id), session));
});

/** Save corrections; `checked: true` vouches for the text against the original. */
export const PUT = actionRoute("radiology", "write", async (req, ctx, session) => {
  return ok(await saveReportText("radiology", parseId((await ctx.params).id), await readJson(req), session));
});
