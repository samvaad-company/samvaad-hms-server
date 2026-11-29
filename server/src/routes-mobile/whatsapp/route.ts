import { mobile, jsonBody } from "@/mobile/gateway";
import { getWhatsapp, setWhatsapp } from "@/mobile/extras-service";

/** App: the patient's WhatsApp number. */
export const GET = mobile(async ({ patient }) => ({ connection: await getWhatsapp(patient) }));
export const POST = mobile(async ({ req, patient }) => ({ connection: await setWhatsapp(patient, (await jsonBody(req)).whatsappNumber) }));
