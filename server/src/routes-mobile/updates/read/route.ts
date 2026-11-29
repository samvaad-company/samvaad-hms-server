import { mobile, jsonBody } from "@/mobile/gateway";
import { BadRequestError } from "@/lib/errors";
import { portalMarkUpdatesRead } from "@/services/portal-updates-service";

/** App: mark updates read. Body { ids: ["rx-7", "lab-31"] } (1 to 200). */
export const POST = mobile(async ({ req, patient }) => {
  const ids = (await jsonBody(req)).ids;
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > 200) throw new BadRequestError("Choose between 1 and 200 updates.");
  await portalMarkUpdatesRead(patient.id, { ids });
  return {};
});
