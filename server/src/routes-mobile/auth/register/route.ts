import { register } from "@/mobile/identity-handlers";

/** App: register a new patient at a hospital. Needs the proof from the verify step (email, or phone while phone sign-in is on). */
export const POST = register;
