import "server-only";
import { executeSql } from "@/lib/db";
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
  await executeSql(
    `INSERT INTO audit_logs (
       requester_hash, subject_id, action, resource_type, resource_id,
       outcome, ip_hash, user_agent, metadata_json, created_at
     )
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
      new Date().toISOString(),
    ]
  );
}

export async function listAuditLogs(params: {
  requesterHash: string;
  limit?: number;
}): Promise<AuditLogItem[]> {
  const res = await executeSql(
    `SELECT
       a.id,
       a.subject_id,
       s.dni_last4,
       a.action,
       a.resource_type,
       a.resource_id,
       a.outcome,
       a.metadata_json,
       a.created_at
     FROM audit_logs a
     LEFT JOIN credit_subjects s ON s.id = a.subject_id
     WHERE a.requester_hash = ?
     ORDER BY a.created_at DESC
     LIMIT ?`,
    [params.requesterHash, params.limit ?? 50]
  );

  return res.rows.map((r) => {
    let metadata: Record<string, unknown> = {};
    if (typeof r.metadata_json === "string") {
      try {
        metadata = JSON.parse(r.metadata_json) as Record<string, unknown>;
      } catch {
        metadata = {};
      }
    }

    return {
      id: Number(r.id ?? 0),
      subjectId: r.subject_id ? String(r.subject_id) : null,
      dniMasked: r.dni_last4 ? maskDni(String(r.dni_last4)) : null,
      action: String(r.action ?? ""),
      resourceType: String(r.resource_type ?? ""),
      resourceId: r.resource_id ? String(r.resource_id) : null,
      outcome: String(r.outcome ?? "SUCCESS") as AuditLogItem["outcome"],
      metadata,
      createdAt: String(r.created_at ?? ""),
    };
  });
}
