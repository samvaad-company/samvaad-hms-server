import { verify } from "@/mobile/identity-handlers";

/** App: check the emailed code. Body { challengeId, otp }. Answers signed in, choose a profile, or register. */
export const POST = verify;
