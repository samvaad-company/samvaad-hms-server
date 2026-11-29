import { mobile } from "@/mobile/gateway";
import { portalUpdates } from "@/services/portal-updates-service";

/** App: what has happened to the patient, newest first. ?limit=50[&since=ISO] */
export const GET = mobile(async ({ patient, url }) => {
  const limit = Math.min(100, Math.max(1, Math.floor(Number(url.searchParams.get("limit"))) || 50));
  const items = await portalUpdates(patient.id, url.searchParams.get("since"), limit);
  return { items: items.map((u) => ({ ...u, text: u.text ?? null, link: u.link ?? null })) };
});
