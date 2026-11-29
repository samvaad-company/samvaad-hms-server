import { mobile, jsonBody, replyCreated } from "@/mobile/gateway";
import { bookAppointment, listAppointments } from "@/mobile/appointments-service";

/** App: the patient's appointments (?scope=upcoming|past, none = all; upcoming soonest first), and booking an in-person one. */
export const GET = mobile(async ({ patient, url }) => ({ appointments: await listAppointments(patient, url.searchParams.get("scope")) }));
export const POST = mobile(async ({ req, patient }) => replyCreated(await bookAppointment(patient, await jsonBody(req))));
