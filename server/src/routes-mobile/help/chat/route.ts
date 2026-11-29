import { mobile, jsonBody } from "@/mobile/gateway";
import { helpChat } from "@/mobile/extras-service";

/** App: the help assistant. Body { messages: [{ role: "user" | "assistant", content }] } (content 1 to 2000). */
export const POST = mobile(async ({ req, patient }) => ({ reply: await helpChat(patient, (await jsonBody(req)).messages) }));
