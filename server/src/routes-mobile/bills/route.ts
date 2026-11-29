import { mobile } from "@/mobile/gateway";
import { portalBills } from "@/services/portal-bills-service";
import { pageParams } from "@/services/portal-common";

/** App: the patient's bills with the pending total. ?status=pending|paid|all&page=1&pageSize=20 */
export const GET = mobile(async ({ patient, url }) => {
  const { page, pageSize } = pageParams(url.searchParams);
  return { ...(await portalBills(patient.id, url.searchParams.get("status") ?? "all", page, pageSize)) };
});
