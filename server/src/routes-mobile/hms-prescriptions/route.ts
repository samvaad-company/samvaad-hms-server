import { mobile } from "@/mobile/gateway";
import { portalPrescriptions } from "@/services/portal-prescriptions-service";
import { pageParams } from "@/services/portal-common";

/** App: the hospital's prescriptions for the patient (drafts are not shown). ?page=1&pageSize=20 */
export const GET = mobile(async ({ patient, url }) => {
  const { page, pageSize } = pageParams(url.searchParams);
  return { items: await portalPrescriptions(patient.id, page, pageSize) };
});
