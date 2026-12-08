import { actionRoute, parseId } from "@/http/crud";
import { reportDownload } from "@/services/report-text-service";
import { reportFileResponse } from "@/services/report-files";

/** The report as a file: ?as=text for the PDF made from the checked text, otherwise the original that was uploaded. */
export const GET = actionRoute("radiology", "read", async (req, ctx, session) => {
  const as = new URL(req.url).searchParams.get("as") === "text" ? "text" : "original";
  return reportFileResponse(await reportDownload("radiology", parseId((await ctx.params).id), as, session));
});
