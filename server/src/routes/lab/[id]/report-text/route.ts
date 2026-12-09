import { actionRoute, parseId } from "@/http/crud";
import { readJson } from "@/http/query";
import { ok } from "@/http/response";
import { getReportText, readReportText, saveReportText } from "@/services/report-text-service";

/** The report's text: checked text for anyone who may see the report, drafts for the people who check them. */
export const GET = actionRoute("lab", "read", async (_req, ctx, session) => {
  return ok(await getReportText("lab", parseId((await ctx.params).id), session));
});

/** Read the attached file into text again. */
export const POST = actionRoute("lab", "write", async (_req, ctx, session) => {
  return ok(await readReportText("lab", parseId((await ctx.params).id), session));
});

/** Save corrections; `checked: true` vouches for the text against the original. */
export const PUT = actionRoute("lab", "write", async (req, ctx, session) => {
  return ok(await saveReportText("lab", parseId((await ctx.params).id), await readJson(req), session));
});
