import { mobile, jsonBody, reply } from "@/mobile/gateway";
import { requestOtp } from "@/mobile/auth-service";

/** App: ask for a sign-in code. Body { phone }. In a non-production setup the code comes back as devOtp. */
export const POST = mobile(async ({ req }) => reply(await requestOtp((await jsonBody(req)).phone)), { auth: false });
