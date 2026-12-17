import "server-only";
import { query } from "@/lib/db";
import { maskDni } from "@/lib/format";
import type { AuditLogItem } from "@/types/credit";

export async function insertAuditLog(params: {
  requesterHash?: string | null;
  subjectId?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  outcome: "SUCCESS" | "DENIED" | "RATE_LIMITED" | "ERROR";
  ipHash?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  await query(
    `INSERT INTO audit_logs (
       user_id, requester_hash, subject_id, action, resource_type, resource_id,
       outcome, ip_hash, user_agent, metadata
     )
     VALUES (NULL, $1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)`,
    [
      params.requesterHash ?? null,
      params.subjectId ?? null,
      params.action,
      params.resourceType,
      params.resourceId ?? null,
      params.outcome,
      params.ipHash ?? null,
      params.userAgent ?? null,
      JSON.stringify(params.metadata ?? {}),
    ]
  );
}

export async function listAuditLogs(params: {
  requesterHash: string;
  limit?: number;
}): Promise<AuditLogItem[]> {
  const res = await query<{
    id: string;
    subject_id: string | null;
    dni_last4: string | null;
    action: string;
    resource_type: string;
    resource_id: string | null;
    outcome: "SUCCESS" | "DENIED" | "RATE_LIMITED" | "ERROR";
    metadata: Record<string, unknown>;
    created_at: Date;
  }>(
    `SELECT
       a.id,
       a.subject_id,
       s.dni_last4,
       a.action,
       a.resource_type,
       a.resource_id,
       a.outcome,
       a.metadata,
       a.created_at
     FROM audit_logs a
     LEFT JOIN credit_subjects s ON s.id = a.subject_id
     WHERE a.requester_hash = $1
     ORDER BY a.created_at DESC
     LIMIT $2`,
    [params.requesterHash, params.limit ?? 50]
  );

  return res.rows.map((r) => ({
    id: Number(r.id),
    userId: null,
    userEmail: "Consulta directa DNI",
    subjectId: r.subject_id,
    dniMasked: r.dni_last4 ? maskDni(r.dni_last4) : null,
    action: r.action,
    resourceType: r.resource_type,
    resourceId: r.resource_id,
    outcome: r.outcome,
    metadata: r.metadata ?? {},
    createdAt: r.created_at.toISOString(),
  }));
}
