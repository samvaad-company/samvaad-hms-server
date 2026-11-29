import { mobile, jsonBody, replyCreated } from "@/mobile/gateway";
import { createUpdateRequest, portalUpdateRequests } from "@/services/portal-profile-service";

/** App: ask the hospital to change the patient's details. Body { changes }. Nothing changes until the front desk applies it. */
export const POST = mobile(async ({ req, patient }) => {
  const r = await createUpdateRequest(patient.id, (await jsonBody(req)).changes);
  return replyCreated({ id: r.id, status: r.status, createdAt: r.requestedAt, changes: r.changes });
});

/** App: the patient's change requests and what became of them. */
export const GET = mobile(async ({ patient }) => ({
  items: (await portalUpdateRequests(patient.id)).map((r) => ({ id: r.id, status: r.status, createdAt: r.requestedAt, changes: r.changes, reason: r.status === "rejected" ? r.decisionNote || null : null })),
}));
