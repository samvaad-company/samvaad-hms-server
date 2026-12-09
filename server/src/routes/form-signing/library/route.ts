/** Saved signatures and stamps used on forms: PUT { kind, doctorId?, image } to save one, DELETE ?assetId= to remove one. Needs the "signing" permission. */
import { type ApiRequest } from "@/http/web";
import { withRoute } from "@/http/handler";
import { readJson } from "@/http/query";
import { ok } from "@/http/response";
import { parseId } from "@/http/crud";
import { requireSession } from "@/auth/server";
import { removeFromLibrary, saveToLibrary } from "@/services/form-signing-service";

export const PUT = withRoute(async (req: ApiRequest) => ok(await saveToLibrary(await readJson(req), await requireSession())));
export const DELETE = withRoute(async (req: ApiRequest) => ok(await removeFromLibrary(parseId(new URL(req.url, "http://localhost").searchParams.get("assetId") ?? ""), await requireSession())));
