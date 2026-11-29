import { mobile, patientView } from "@/mobile/gateway";
import { patientsByPhone } from "@/mobile/auth-service";

/** App: every profile on this phone. */
export const GET = mobile(async ({ phone, patient }) => {
  const all = await patientsByPhone(phone || patient.phone);
  const list = all.some((p) => p.id === patient.id) ? all : [patient, ...all];
  return { profiles: await Promise.all(list.map(patientView)) };
});
