import { type ApiRequest } from "@/http/web";
import { withRoute } from "@/http/handler";
import { readJson } from "@/http/query";
import { ok } from "@/http/response";
import { validate } from "@/lib/validation";
import { clientIp } from "@/lib/login-throttle";
import { rootLogin, toRootDTO } from "@/services/root-auth-service";
import { setRootCookie } from "@/auth/root-session";

const schema = {
  email: { type: "string", required: true, max: 160 },
  password: { type: "string", required: true, min: 1, max: 200 },
  code: { type: "string", required: false, max: 12 },
} as const;

/** Root sign-in. When the account has two-step sign-in on and no code was sent, answers `{ twoStepRequired: true }` without a cookie. */
export const POST = withRoute(async (req: ApiRequest) => {
  const body = validate(schema, await readJson(req));
  const result = await rootLogin(body, clientIp(req));
  if ("twoStepRequired" in result) return ok({ twoStepRequired: true });
  const res = ok({ admin: toRootDTO(result.admin) });
  await setRootCookie(res, result.admin);
  return res;
});
