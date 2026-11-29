import { mobile, reply } from "@/mobile/gateway";
import { savePhoto } from "@/mobile/photo-service";
import { BadRequestError } from "@/lib/errors";

/** App: set the profile photo. multipart/form-data with `photo` (an image, at most 5 MB). Returns its link. */
export const POST = mobile(async ({ req, patient }) => {
  const form = await req.formData().catch(() => null);
  const photo = form?.get("photo");
  if (!(photo instanceof File)) throw new BadRequestError("Please upload an image file.");
  return reply({ photoUrl: await savePhoto(patient, photo, req) });
});
