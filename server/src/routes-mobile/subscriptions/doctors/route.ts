import { mobile, jsonBody, idOf } from "@/mobile/gateway";
import { connectDoctor, disconnectDoctor, myDoctors } from "@/mobile/directory-service";

/** App: the doctors the patient has connected to ("My doctors"); connect with POST { doctorId }, disconnect with DELETE { doctorId }. */
export const GET = mobile(async ({ patient }) => ({ doctors: await myDoctors(patient) }));
export const POST = mobile(async ({ req, patient }) => { await connectDoctor(patient, idOf((await jsonBody(req)).doctorId)); return {}; });
export const DELETE = mobile(async ({ req, patient }) => { await disconnectDoctor(patient, idOf((await jsonBody(req)).doctorId)); return {}; });
