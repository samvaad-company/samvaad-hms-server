import { mobile } from "@/mobile/gateway";
import { markAllRead } from "@/mobile/extras-service";

export const POST = mobile(async ({ patient }) => { await markAllRead(patient); return {}; });
