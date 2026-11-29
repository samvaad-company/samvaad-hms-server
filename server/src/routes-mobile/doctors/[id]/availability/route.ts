import { mobile, idOf } from "@/mobile/gateway";
import { availability } from "@/mobile/appointments-service";

/** App: for the date strip, how many open times a doctor has on each of the next days. ?mode=in_person|video&days=21 (1 to 31, starting today) */
export const GET = mobile(async ({ patient, params, url }) => ({ ...(await availability(patient, idOf(params.id), url.searchParams)) }));
