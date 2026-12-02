import { resend } from "@/mobile/identity-handlers";

/** App: a new email code for the same sign-in. Body { challengeId }. */
export const POST = resend;
