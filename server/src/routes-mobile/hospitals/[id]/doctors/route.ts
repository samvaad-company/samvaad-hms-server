import { mobile, idOf } from "@/mobile/gateway";
import { doctorsOfHospital } from "@/mobile/directory-service";

export const GET = mobile(async ({ params }) => ({ doctors: await doctorsOfHospital(idOf(params.id)) }));
