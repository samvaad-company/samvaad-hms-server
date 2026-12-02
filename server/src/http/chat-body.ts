import { type ApiRequest, type ApiResponse } from "@/http/web";
import { BadRequestError } from "@/lib/errors";

const MAX_BYTES = 32 * 1024;

/** A chat request body: small, JSON, and sent as JSON (which a form on another site cannot do). */
export async function readChatBody(req: ApiRequest): Promise<unknown> {
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) throw new BadRequestError("Send JSON");
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES) throw new BadRequestError("The request is too large");
  const text = await req.text();
  if (Buffer.byteLength(text) > MAX_BYTES) throw new BadRequestError("The request is too large");
  try { return JSON.parse(text); } catch { throw new BadRequestError("Send JSON"); }
}

/** Chat content must not be kept by any cache between the server and the person. */
export function noStore(res: ApiResponse): ApiResponse {
  res.headers.set("cache-control", "no-store");
  return res;
}
