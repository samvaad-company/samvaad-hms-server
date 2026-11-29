/** Small helpers over the one table the mobile app keeps its own data in (mobile_records). */
import { mobileRecordsRepo } from "@/repositories";
import { type MobileRecordRow } from "@/db/tables";

const byKind = (kind: string, patientId: number | null, key?: string) => ({
  unpaged: true,
  filters: [
    { column: "kind", op: "eq" as const, value: kind },
    ...(patientId != null ? [{ column: "patient_id", op: "eq" as const, value: patientId }] : []),
    ...(key != null ? [{ column: "key", op: "eq" as const, value: key }] : []),
  ],
}) as never;

export async function listRecs(kind: string, patientId: number | null, key?: string): Promise<MobileRecordRow[]> {
  const { rows } = await mobileRecordsRepo.listRows(byKind(kind, patientId, key));
  return (rows as MobileRecordRow[]).filter((r) => (patientId == null ? r.patient_id == null : r.patient_id === patientId));
}

export async function getRec(kind: string, patientId: number | null, key: string): Promise<MobileRecordRow | null> {
  return (await listRecs(kind, patientId, key))[0] ?? null;
}

/** Creates the row, or replaces its data when there is one already. */
export async function putRec(kind: string, patientId: number | null, key: string, data: Record<string, unknown>, hospitalId: number | null = null): Promise<MobileRecordRow> {
  const have = await getRec(kind, patientId, key);
  if (have) return (await mobileRecordsRepo.update(have.id, { data } as never)) as MobileRecordRow;
  return (await mobileRecordsRepo.create({ hospital_id: hospitalId, patient_id: patientId, kind, key, data } as never)) as MobileRecordRow;
}

export async function delRec(id: number): Promise<void> {
  await mobileRecordsRepo.remove(id);
}
