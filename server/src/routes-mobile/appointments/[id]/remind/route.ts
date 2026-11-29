import { mobile, idOf } from "@/mobile/gateway";
import { clearReminder, getReminder, setReminder } from "@/mobile/appointments-service";

/** App: a reminder for an appointment (one hour before it). */
export const GET = mobile(async ({ patient, params }) => ({ reminder: await getReminder(patient, idOf(params.id)) }));
export const POST = mobile(async ({ patient, params }) => ({ reminder: await setReminder(patient, idOf(params.id)) }));
export const DELETE = mobile(async ({ patient, params }) => { await clearReminder(patient, idOf(params.id)); return {}; });
