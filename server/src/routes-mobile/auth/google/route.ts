import { start } from "@/mobile/identity-handlers";

/** App: send the Firebase ID token after "Continue with Google"; an email code is sent to the verified address. Body { idToken, deviceId? }. */
export const POST = start("google.com");
