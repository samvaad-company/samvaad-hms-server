import { mobile } from "@/mobile/gateway";
import { portalRecords } from "@/services/portal-records-service";
import { pageParams } from "@/services/portal-common";

/** App: the patient's lab and radiology reports and documents. ?kind=all|lab|radiology|document&page=1&pageSize=20 */
export const GET = mobile(async ({ patient, url }) => {
  const { page, pageSize } = pageParams(url.searchParams);
  const k = url.searchParams.get("kind") ?? "";
  return { items: await portalRecords(patient.id, ["lab", "radiology", "document"].includes(k) ? k : "all", page, pageSize) };
});
