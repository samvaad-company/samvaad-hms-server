import { mobile } from "@/mobile/gateway";
import { markNotificationRead } from "@/mobile/extras-service";

/** App: mark one notification read (its id is the update id, such as rx-7). */
export const PATCH = mobile(async ({ patient, params }) => { await markNotificationRead(patient, params.id); return {}; });
