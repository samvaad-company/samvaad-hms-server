import { start } from "@/mobile/identity-handlers";

/** App: same as /auth/google, for "Continue with Apple". Body { idToken, deviceId? }. */
export const POST = start("apple.com");
