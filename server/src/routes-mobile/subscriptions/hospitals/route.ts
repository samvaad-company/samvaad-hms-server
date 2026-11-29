import { mobile, jsonBody, idOf } from "@/mobile/gateway";
import { connectHospital, disconnectHospital, myHospitals } from "@/mobile/directory-service";

/** App: the hospitals the patient has connected to (their own is always included); connect with POST { hospitalId }, disconnect with DELETE { hospitalId }. */
export const GET = mobile(async ({ patient }) => ({ hospitals: await myHospitals(patient) }));
export const POST = mobile(async ({ req, patient }) => { await connectHospital(patient, idOf((await jsonBody(req)).hospitalId)); return {}; });
export const DELETE = mobile(async ({ req, patient }) => { await disconnectHospital(patient, idOf((await jsonBody(req)).hospitalId)); return {}; });
