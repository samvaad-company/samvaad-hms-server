import { ApiResponse } from "@/http/web";
import { mobile } from "@/mobile/gateway";
import { readPhoto } from "@/mobile/photo-service";

/** The picture behind a photo link. The signed token in the link is the only credential (an image view can't send a header). */
export const GET = mobile(async ({ params }) => {
  const { data, mime } = await readPhoto(params.token);
  return new ApiResponse(new Uint8Array(data), { status: 200, headers: { "Content-Type": mime, "Content-Length": String(data.length), "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } });
}, { auth: false });
