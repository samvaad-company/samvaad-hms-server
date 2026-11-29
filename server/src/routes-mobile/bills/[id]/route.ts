import { mobile, idOf } from "@/mobile/gateway";
import { portalBill } from "@/services/portal-bills-service";

/** App: one bill with its lines. Paying online is not offered yet (onlinePaymentAvailable is false). */
export const GET = mobile(async ({ patient, params }) => ({ ...(await portalBill(idOf(params.id), patient.id)), onlinePaymentAvailable: false }));
