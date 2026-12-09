import { rootRoute } from "@/http/root";
import { ok } from "@/http/response";
import { listHospitals } from "@/services/root-hospitals-service";

export const GET = rootRoute(async () => ok(await listHospitals()));
