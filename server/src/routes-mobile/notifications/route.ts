import { mobile } from "@/mobile/gateway";
import { notifications } from "@/mobile/extras-service";

/** App: the notifications list (what has happened to the patient), newest first. */
export const GET = mobile(async ({ patient }) => ({ notifications: await notifications(patient) }));
