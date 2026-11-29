import { mobile, idOf } from "@/mobile/gateway";
import { oneDoctor } from "@/mobile/directory-service";

export const GET = mobile(async ({ patient, params }) => ({ doctor: await oneDoctor(patient, idOf(params.id)) }));
