import { rootRoute } from "@/http/root";
import { readJson } from "@/http/query";
import { ok } from "@/http/response";
import { validate } from "@/lib/validation";
import { changeRootPassword, toRootDTO } from "@/services/root-auth-service";
import { setRootCookie } from "@/auth/root-session";

const schema = { current: { type: "string", required: true, max: 200 }, next: { type: "string", required: true, max: 200 } } as const;

/** Changing the password signs every other session out; this one gets a fresh cookie. */
export const POST = rootRoute(async (req, _ctx, root) => {
  const b = validate(schema, await readJson(req));
  const admin = await changeRootPassword(root, b.current, b.next);
  const res = ok(toRootDTO(admin));
  await setRootCookie(res, admin);
  return res;
});
