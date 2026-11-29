import { mobile } from "@/mobile/gateway";
import { doctorsOfHospital } from "@/mobile/directory-service";

/** App: the doctors at the patient's own hospital. */
export const GET = mobile(async ({ patient }) => ({ doctors: await doctorsOfHospital(patient.hospital_id) }));
