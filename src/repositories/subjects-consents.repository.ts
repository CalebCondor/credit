import "server-only";
import crypto from "node:crypto";
import { decryptSensitive, encryptSensitive, hmacDni } from "@/lib/crypto";
import { executeSql } from "@/lib/db";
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

function asString(val: unknown): string {
  return typeof val === "string" ? val : String(val ?? "");
}

function asNullableString(val: unknown): string | null {
  return val === null || val === undefined ? null : String(val);
}

function parseJsonStringArray(raw: unknown): string[] {
  if (typeof raw !== "string") return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export async function upsertCreditSubject(params: {
  dni: string;
  fullName?: string | null;
  sbsCode?: string | null;
  identityVerifiedSource?: string | null;
}): Promise<CreditSubjectEntity> {
  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const dniHash = hmacDni(params.dni);
  const dniEncrypted = encryptSensitive(params.dni);
  const dniLast4 = params.dni.slice(-4);
  const cleanName = params.fullName?.trim() || null;
  const fullNameEncrypted = cleanName ? encryptSensitive(cleanName) : null;
  const sbsCodeEncrypted = params.sbsCode
    ? encryptSensitive(params.sbsCode.trim())
    : null;
  const verifiedSource = params.identityVerifiedSource ?? null;
  const verifiedAt = verifiedSource ? nowIso : null;

  const res = await executeSql(
    `INSERT INTO credit_subjects (
       id, dni_hmac, dni_encrypted, dni_last4, full_name_encrypted,
       sbs_code_encrypted, identity_verified_source, identity_verified_at,
       created_at, updated_at
     )
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (dni_hmac)
     DO UPDATE SET
       full_name_encrypted = COALESCE(excluded.full_name_encrypted, credit_subjects.full_name_encrypted),
       sbs_code_encrypted = COALESCE(excluded.sbs_code_encrypted, credit_subjects.sbs_code_encrypted),
       identity_verified_source = COALESCE(excluded.identity_verified_source, credit_subjects.identity_verified_source),
       identity_verified_at = COALESCE(excluded.identity_verified_at, credit_subjects.identity_verified_at),
       updated_at = excluded.updated_at
     RETURNING id, dni_last4, full_name_encrypted, sbs_code_encrypted, identity_verified_source, identity_verified_at`,
    [
      id,
      dniHash,
      dniEncrypted,
      dniLast4,
      fullNameEncrypted,
      sbsCodeEncrypted,
      verifiedSource,
      verifiedAt,
      nowIso,
      nowIso,
    ]
  );

  const row = res.rows[0];
  const rowLast4 = asString(row.dni_last4);
  const fullNameEnc = asNullableString(row.full_name_encrypted);
  const sbsCodeEnc = asNullableString(row.sbs_code_encrypted);

  return {
    id: asString(row.id),
    dniMasked: maskDni(rowLast4),
    dniLast4: rowLast4,
    fullName: fullNameEnc ? decryptSensitive(fullNameEnc) : null,
    sbsCode: sbsCodeEnc ? decryptSensitive(sbsCodeEnc) : null,
    identityVerifiedSource: asNullableString(row.identity_verified_source),
    identityVerifiedAt: asNullableString(row.identity_verified_at),
  };
}

export async function findSubjectByDni(
  dni: string
): Promise<CreditSubjectEntity | null> {
  const dniHash = hmacDni(dni);
  const res = await executeSql(
    `SELECT id, dni_last4, full_name_encrypted, sbs_code_encrypted, identity_verified_source, identity_verified_at
     FROM credit_subjects
     WHERE dni_hmac = ?
     LIMIT 1`,
    [dniHash]
  );

  const row = res.rows[0];
  if (!row) return null;

  const rowLast4 = asString(row.dni_last4);
  const fullNameEnc = asNullableString(row.full_name_encrypted);
  const sbsCodeEnc = asNullableString(row.sbs_code_encrypted);

  return {
    id: asString(row.id),
    dniMasked: maskDni(rowLast4),
    dniLast4: rowLast4,
    fullName: fullNameEnc ? decryptSensitive(fullNameEnc) : null,
    sbsCode: sbsCodeEnc ? decryptSensitive(sbsCodeEnc) : null,
    identityVerifiedSource: asNullableString(row.identity_verified_source),
    identityVerifiedAt: asNullableString(row.identity_verified_at),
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
  const id = crypto.randomUUID();
  const grantedAt = new Date().toISOString();
  const expiresAt = params.expiresAt.toISOString();
  const holderEncrypted = encryptSensitive(params.holderFullName.trim());

  await executeSql(
    `INSERT INTO consents (
       id, subject_id, requester_hash, holder_full_name_encrypted,
       purpose, scope_json, consent_version, legal_text_hash,
       accepted_terms, ip_hash, user_agent, granted_at, expires_at
     )
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
    [
      id,
      params.subjectId,
      params.requesterHash,
      holderEncrypted,
      params.purpose,
      JSON.stringify(params.scope),
      params.consentVersion,
      params.legalTextHash,
      params.ipHash,
      params.userAgent,
      grantedAt,
      expiresAt,
    ]
  );

  return {
    id,
    subjectId: params.subjectId,
    requesterHash: params.requesterHash,
    holderFullName: params.holderFullName.trim(),
    purpose: params.purpose,
    scope: params.scope,
    consentVersion: params.consentVersion,
    grantedAt,
    expiresAt,
    revokedAt: null,
  };
}

export async function findValidConsentById(params: {
  consentId: string;
  subjectId: string;
  requesterHash: string;
}): Promise<ActiveConsentEntity | null> {
  const nowIso = new Date().toISOString();
  const res = await executeSql(
    `SELECT id, subject_id, requester_hash, holder_full_name_encrypted,
            purpose, scope_json, consent_version, granted_at, expires_at, revoked_at
     FROM consents
     WHERE id = ?
       AND subject_id = ?
       AND requester_hash = ?
       AND revoked_at IS NULL
       AND expires_at > ?
     LIMIT 1`,
    [params.consentId, params.subjectId, params.requesterHash, nowIso]
  );

  const row = res.rows[0];
  if (!row) return null;

  return {
    id: asString(row.id),
    subjectId: asString(row.subject_id),
    requesterHash: asString(row.requester_hash),
    holderFullName: decryptSensitive(asString(row.holder_full_name_encrypted)),
    purpose: asString(row.purpose),
    scope: parseJsonStringArray(row.scope_json),
    consentVersion: asString(row.consent_version),
    grantedAt: asString(row.granted_at),
    expiresAt: asString(row.expires_at),
    revokedAt: asNullableString(row.revoked_at),
  };
}

export async function listConsentsForRequester(
  requesterHash: string
): Promise<Array<ActiveConsentEntity & { dniMasked: string; isExpired: boolean }>> {
  const nowIso = new Date().toISOString();
  const res = await executeSql(
    `SELECT c.id, c.subject_id, c.requester_hash, c.holder_full_name_encrypted,
            c.purpose, c.scope_json, c.consent_version, c.granted_at, c.expires_at, c.revoked_at,
            s.dni_last4
     FROM consents c
     INNER JOIN credit_subjects s ON s.id = c.subject_id
     WHERE c.requester_hash = ?
     ORDER BY c.granted_at DESC
     LIMIT 50`,
    [requesterHash]
  );

  return res.rows.map((row) => {
    const expiresAt = asString(row.expires_at);
    return {
      id: asString(row.id),
      subjectId: asString(row.subject_id),
      requesterHash: asString(row.requester_hash),
      holderFullName: decryptSensitive(asString(row.holder_full_name_encrypted)),
      purpose: asString(row.purpose),
      scope: parseJsonStringArray(row.scope_json),
      consentVersion: asString(row.consent_version),
      grantedAt: asString(row.granted_at),
      expiresAt,
      revokedAt: asNullableString(row.revoked_at),
      dniMasked: maskDni(asString(row.dni_last4)),
      isExpired: expiresAt <= nowIso,
    };
  });
}

export async function revokeConsent(params: {
  consentId: string;
  requesterHash: string;
  reason: string;
}): Promise<boolean> {
  const res = await executeSql(
    `UPDATE consents
     SET revoked_at = ?, revocation_reason = ?
     WHERE id = ?
       AND requester_hash = ?
       AND revoked_at IS NULL`,
    [
      new Date().toISOString(),
      params.reason,
      params.consentId,
      params.requesterHash,
    ]
  );
  return res.rowsAffected > 0;
}
