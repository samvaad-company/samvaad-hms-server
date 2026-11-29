import { mobile, jsonBody, idOf } from "@/mobile/gateway";
import { BadRequestError } from "@/lib/errors";
import { cancelAppointment, getAppointment, rescheduleAppointment } from "@/mobile/appointments-service";

export const GET = mobile(async ({ patient, params }) => ({ appointment: await getAppointment(patient, idOf(params.id)) }));

/** App: cancel ({ action: "cancel" }) or reschedule ({ action: "reschedule", date, time }) the patient's own appointment. */
export const PATCH = mobile(async ({ req, patient, params }) => {
  const id = idOf(params.id);
  const body = await jsonBody(req);
  if (body.action === "cancel") { await cancelAppointment(patient, id); return {}; }
  if (body.action === "reschedule") return { appointment: await rescheduleAppointment(patient, id, body) };
  throw new BadRequestError("Choose cancel or reschedule.");
});
