import { rootRoute } from "@/http/root";
import { ok } from "@/http/response";
import { HMS_MODULES } from "@shared/types/modules";

/** The catalogue of modules a hospital can be given (name, group, what it covers). */
export const GET = rootRoute(async () => ok(HMS_MODULES.map(({ key, label, description, group }) => ({ key, label, description, group }))));
