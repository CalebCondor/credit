import "server-only";
import { decryptSensitive, encryptSensitive, hmacDni } from "@/lib/crypto";
import { query } from "@/lib/db";
import { maskDni } from "@/lib/format";

export interface CreditSubjectEntity {
  id: string;
  dniMasked: string;
  dniLast4: string;
  fullName: string | null;
  sbsCode: string | null;
  identityVerifiedSource: string | null;
  identityVerifiedAt: string | null;
}

export interface ActiveConsentEntity {
  id: string;
  subjectId: string;
  requesterHash: string;
  holderFullName: string;
  purpose: string;
  scope: string[];
  consentVersion: string;
  grantedAt: string;
  expiresAt: string;
  revokedAt: string | null;
}

export async function upsertCreditSubject(params: {
  dni: string;
  fullName?: string | null;
  sbsCode?: string | null;
  identityVerifiedSource?: string | null;
}): Promise<CreditSubjectEntity> {
  const dniHash = hmacDni(params.dni);
  const dniEncrypted = encryptSensitive(params.dni);
  const dniLast4 = params.dni.slice(-4);
  const cleanName = params.fullName?.trim() || null;
  const fullNameEncrypted = cleanName ? encryptSensitive(cleanName) : null;
  const sbsCodeEncrypted = params.sbsCode
    ? encryptSensitive(params.sbsCode.trim())
    : null;

  const res = await query<{
    id: string;
    dni_last4: string;
    full_name_encrypted: string | null;
    sbs_code_encrypted: string | null;
    identity_verified_source: string | null;
    identity_verified_at: Date | null;
  }>(
    `INSERT INTO credit_subjects (
       dni_hmac, dni_encrypted, dni_last4, full_name_encrypted,
       sbs_code_encrypted, identity_verified_source, identity_verified_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $6 IS NOT NULL THEN NOW() ELSE NULL END)
     ON CONFLICT (dni_hmac)
     DO UPDATE SET
       full_name_encrypted = COALESCE(EXCLUDED.full_name_encrypted, credit_subjects.full_name_encrypted),
       sbs_code_encrypted = COALESCE(EXCLUDED.sbs_code_encrypted, credit_subjects.sbs_code_encrypted),
       identity_verified_source = COALESCE(EXCLUDED.identity_verified_source, credit_subjects.identity_verified_source),
       identity_verified_at = COALESCE(EXCLUDED.identity_verified_at, credit_subjects.identity_verified_at),
       updated_at = NOW()
     RETURNING id, dni_last4, full_name_encrypted, sbs_code_encrypted, identity_verified_source, identity_verified_at`,
    [
      dniHash,
      dniEncrypted,
      dniLast4,
      fullNameEncrypted,
      sbsCodeEncrypted,
      params.identityVerifiedSource ?? null,
    ]
  );

  const row = res.rows[0];
  return {
    id: row.id,
    dniMasked: maskDni(row.dni_last4),
    dniLast4: row.dni_last4,
    fullName: row.full_name_encrypted
      ? decryptSensitive(row.full_name_encrypted)
      : null,
    sbsCode: row.sbs_code_encrypted
      ? decryptSensitive(row.sbs_code_encrypted)
      : null,
    identityVerifiedSource: row.identity_verified_source,
    identityVerifiedAt: row.identity_verified_at?.toISOString() ?? null,
  };
}

export async function findSubjectByDni(
  dni: string
): Promise<CreditSubjectEntity | null> {
  const dniHash = hmacDni(dni);
  const res = await query<{
    id: string;
    dni_last4: string;
    full_name_encrypted: string | null;
    sbs_code_encrypted: string | null;
    identity_verified_source: string | null;
    identity_verified_at: Date | null;
  }>(
    `SELECT id, dni_last4, full_name_encrypted, sbs_code_encrypted, identity_verified_source, identity_verified_at
     FROM credit_subjects
     WHERE dni_hmac = $1
     LIMIT 1`,
    [dniHash]
  );

  const row = res.rows[0];
  if (!row) return null;

  return {
    id: row.id,
    dniMasked: maskDni(row.dni_last4),
    dniLast4: row.dni_last4,
    fullName: row.full_name_encrypted
      ? decryptSensitive(row.full_name_encrypted)
      : null,
    sbsCode: row.sbs_code_encrypted
      ? decryptSensitive(row.sbs_code_encrypted)
      : null,
    identityVerifiedSource: row.identity_verified_source,
    identityVerifiedAt: row.identity_verified_at?.toISOString() ?? null,
  };
}

export async function createConsent(params: {
  subjectId: string;
  requesterHash: string;
  holderFullName: string;
  purpose: string;
  scope: string[];
  consentVersion: string;
  legalTextHash: string;
  ipHash: string;
  userAgent: string;
  expiresAt: Date;
}): Promise<ActiveConsentEntity> {
  const holderEncrypted = encryptSensitive(params.holderFullName.trim());
  const res = await query<{
    id: string;
    subject_id: string;
    requester_hash: string;
    holder_full_name_encrypted: string;
    purpose: string;
    scope: string[];
    consent_version: string;
    granted_at: Date;
    expires_at: Date;
    revoked_at: Date | null;
  }>(
    `INSERT INTO consents (
       subject_id, requested_by_user_id, requester_hash, holder_full_name_encrypted,
       purpose, scope, consent_version, legal_text_hash,
       accepted_terms, ip_hash, user_agent, expires_at
     )
     VALUES ($1, NULL, $2, $3, $4, $5, $6, $7, TRUE, $8, $9, $10)
     RETURNING id, subject_id, requester_hash, holder_full_name_encrypted,
               purpose, scope, consent_version, granted_at, expires_at, revoked_at`,
    [
      params.subjectId,
      params.requesterHash,
      holderEncrypted,
      params.purpose,
      params.scope,
      params.consentVersion,
      params.legalTextHash,
      params.ipHash,
      params.userAgent,
      params.expiresAt.toISOString(),
    ]
  );

  const row = res.rows[0];
  return {
    id: row.id,
    subjectId: row.subject_id,
    requesterHash: row.requester_hash,
    holderFullName: decryptSensitive(row.holder_full_name_encrypted),
    purpose: row.purpose,
    scope: row.scope,
    consentVersion: row.consent_version,
    grantedAt: row.granted_at.toISOString(),
    expiresAt: row.expires_at.toISOString(),
    revokedAt: row.revoked_at?.toISOString() ?? null,
  };
}

export async function findValidConsentById(params: {
  consentId: string;
  subjectId: string;
  requesterHash: string;
}): Promise<ActiveConsentEntity | null> {
  const res = await query<{
    id: string;
    subject_id: string;
    requester_hash: string;
    holder_full_name_encrypted: string;
    purpose: string;
    scope: string[];
    consent_version: string;
    granted_at: Date;
    expires_at: Date;
    revoked_at: Date | null;
  }>(
    `SELECT id, subject_id, requester_hash, holder_full_name_encrypted,
            purpose, scope, consent_version, granted_at, expires_at, revoked_at
     FROM consents
     WHERE id = $1
       AND subject_id = $2
       AND requester_hash = $3
       AND revoked_at IS NULL
       AND expires_at > NOW()
     LIMIT 1`,
    [params.consentId, params.subjectId, params.requesterHash]
  );

  const row = res.rows[0];
  if (!row) return null;

  return {
    id: row.id,
    subjectId: row.subject_id,
    requesterHash: row.requester_hash,
    holderFullName: decryptSensitive(row.holder_full_name_encrypted),
    purpose: row.purpose,
    scope: row.scope,
    consentVersion: row.consent_version,
    grantedAt: row.granted_at.toISOString(),
    expiresAt: row.expires_at.toISOString(),
    revokedAt: row.revoked_at?.toISOString() ?? null,
  };
}

export async function listConsentsForRequester(
  requesterHash: string
): Promise<Array<ActiveConsentEntity & { dniMasked: string; isExpired: boolean }>> {
  const res = await query<{
    id: string;
    subject_id: string;
    requester_hash: string;
    holder_full_name_encrypted: string;
    purpose: string;
    scope: string[];
    consent_version: string;
    granted_at: Date;
    expires_at: Date;
    revoked_at: Date | null;
    dni_last4: string;
    is_expired: boolean;
  }>(
    `SELECT c.id, c.subject_id, c.requester_hash, c.holder_full_name_encrypted,
            c.purpose, c.scope, c.consent_version, c.granted_at, c.expires_at, c.revoked_at,
            s.dni_last4,
            (c.expires_at <= NOW()) AS is_expired
     FROM consents c
     INNER JOIN credit_subjects s ON s.id = c.subject_id
     WHERE c.requester_hash = $1
     ORDER BY c.granted_at DESC
     LIMIT 50`,
    [requesterHash]
  );

  return res.rows.map((row) => ({
    id: row.id,
    subjectId: row.subject_id,
    requesterHash: row.requester_hash,
    holderFullName: decryptSensitive(row.holder_full_name_encrypted),
    purpose: row.purpose,
    scope: row.scope,
    consentVersion: row.consent_version,
    grantedAt: row.granted_at.toISOString(),
    expiresAt: row.expires_at.toISOString(),
    revokedAt: row.revoked_at?.toISOString() ?? null,
    dniMasked: maskDni(row.dni_last4),
    isExpired: row.is_expired,
  }));
}

export async function revokeConsent(params: {
  consentId: string;
  requesterHash: string;
  reason: string;
}): Promise<boolean> {
  const res = await query(
    `UPDATE consents
     SET revoked_at = NOW(), revocation_reason = $3
     WHERE id = $1
       AND requester_hash = $2
       AND revoked_at IS NULL`,
    [params.consentId, params.requesterHash, params.reason]
  );
  return (res.rowCount ?? 0) > 0;
}
