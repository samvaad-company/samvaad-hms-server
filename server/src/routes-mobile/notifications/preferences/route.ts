import { mobile, jsonBody } from "@/mobile/gateway";
import { getPrefs, setPrefs } from "@/mobile/extras-service";

/** App: which notifications the patient wants. Any of medicineReminders, appointmentReminders, prescriptionNotifications, reportNotifications, paused. */
export const GET = mobile(async ({ patient }) => ({ preferences: await getPrefs(patient) }));
export const PATCH = mobile(async ({ req, patient }) => ({ preferences: await setPrefs(patient, await jsonBody(req)) }));
