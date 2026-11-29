import { mobile } from "@/mobile/gateway";
import { todayMedicines } from "@/mobile/medicines-service";

/** App: the doses to take today, from the reminder plans, with whether each was taken or skipped. */
export const GET = mobile(async ({ patient }) => ({ medicines: await todayMedicines(patient) }));
