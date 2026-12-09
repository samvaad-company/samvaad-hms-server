/** The root admin's own trail: every `root:*` entry in the audit log, newest first (they also sit in each hospital's chain). */
import { auditRepo } from "@/repositories";
import { type AuditLogRow } from "@/db/tables";

export async function listRootAudit(o: { hospitalId?: number; page?: number; pageSize?: number }) {
  const pageSize = Math.min(100, Math.max(1, o.pageSize || 30));
  const page = Math.max(1, o.page || 1);
  const filters = [{ column: "entity", op: "like" as const, value: "root:" }, ...(o.hospitalId ? [{ column: "hospital_id", op: "eq" as const, value: o.hospitalId }] : [])];
  const { rows, total } = await auditRepo.listRows({ filters, sort: [{ column: "id", direction: "desc" }], page, pageSize });
  return {
    page, pageSize, total,
    rows: (rows as AuditLogRow[]).map((r) => {
      const { _chain: _ignored, ...meta } = (r.meta ?? {}) as Record<string, unknown>;
      void _ignored;
      return { id: r.id, at: r.created_at, who: r.actor_name, action: r.action, entity: r.entity.replace(/^root:/, ""), entityId: r.entity_id, hospitalId: r.hospital_id ?? null, meta };
    }),
  };
}
