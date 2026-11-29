import { mobile } from "@/mobile/gateway";
import { listHospitals } from "@/mobile/directory-service";

/** App: the hospitals. Open without a login: the register screen lists them before the patient has one. */
export const GET = mobile(async () => ({ hospitals: await listHospitals() }), { auth: false });
