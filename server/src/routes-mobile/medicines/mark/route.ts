import { mobile, jsonBody } from "@/mobile/gateway";
import { markDose } from "@/mobile/medicines-service";

/** App: mark today's dose taken or skipped. Body { prescriptionItemId, scheduledTime: "HH:mm", status: "taken" | "skipped" }. */
export const POST = mobile(async ({ req, patient }) => { await markDose(patient, await jsonBody(req)); return {}; });
