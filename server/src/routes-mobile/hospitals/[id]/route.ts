import { mobile, idOf } from "@/mobile/gateway";
import { getHospital } from "@/mobile/directory-service";

export const GET = mobile(async ({ params }) => ({ hospital: await getHospital(idOf(params.id)) }));
