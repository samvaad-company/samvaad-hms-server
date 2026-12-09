import { rootRoute } from "@/http/root";
import { readJson } from "@/http/query";
import { ok } from "@/http/response";
import { validate } from "@/lib/validation";
import { beginTwoStep, confirmTwoStep, disableTwoStep, toRootDTO } from "@/services/root-auth-service";
import { setRootCookie } from "@/auth/root-session";
import { BadRequestError } from "@/lib/errors";

const schema = {
  action: { type: "enum", required: true, values: ["begin", "confirm", "disable"] },
  code: { type: "string", required: false, max: 12 },
  setupToken: { type: "string", required: false, max: 600 },
  password: { type: "string", required: false, max: 200 },
} as const;

/** Two-step sign-in: `begin` returns a secret to scan, `confirm` proves the app has it and turns it on, `disable` needs password and code. */
export const POST = rootRoute(async (req, _ctx, root) => {
  const b = validate(schema, await readJson(req));
  if (b.action === "begin") return ok(await beginTwoStep(root));
  if (!b.code) throw new BadRequestError("Enter the 6-digit code.");
  const admin = b.action === "confirm" ? await confirmTwoStep(root, b.setupToken ?? "", b.code) : await disableTwoStep(root, b.password ?? "", b.code);
  const res = ok(toRootDTO(admin));
  await setRootCookie(res, admin);
  return res;
});
