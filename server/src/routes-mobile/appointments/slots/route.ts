import { mobile } from "@/mobile/gateway";
import { slots } from "@/mobile/appointments-service";

/** App: the times a doctor can be booked on one day. ?doctorId=&date=YYYY-MM-DD&mode=in_person|video[&excludeAppointmentId=] */
export const GET = mobile(async ({ patient, url }) => ({ ...(await slots(patient, url.searchParams)) }));
