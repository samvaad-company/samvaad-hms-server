import { mobile, idOf } from "@/mobile/gateway";
import { prescriptionDetail } from "@/mobile/medicines-service";

export const GET = mobile(async ({ patient, params }) => ({ prescription: await prescriptionDetail(patient, idOf(params.id)) }));
