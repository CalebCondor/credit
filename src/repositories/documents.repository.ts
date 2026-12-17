import "server-only";
import crypto from "node:crypto";
import { decryptSensitive, encryptSensitive } from "@/lib/crypto";
import { executeSql, withTransaction } from "@/lib/db";
import { maskDni } from "@/lib/format";
import type {
  DniMatchStatus,
  DocumentObligationRecord,
  DocumentSourceType,
  ExtractedObligationInput,
  ExtractionMethod,
  ImportedDocumentRecord,
  ImportedDocumentWithObligations,
  ObligationStatus,
  PaymentHistoryEntry,
  SbsClassification,
} from "@/types/credit";
import { canonicalizeEntity } from "@/services/consolidation.service";

function asString(val: unknown): string {
  return typeof val === "string" ? val : String(val ?? "");
}

function asNullableString(val: unknown): string | null {
  return val === null || val === undefined ? null : String(val);
}

function asNumber(val: unknown): number {
  const num = Number(val ?? 0);
  return Number.isFinite(num) ? num : 0;
}

function asNullableNumber(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function parsePaymentHistory(raw: unknown): PaymentHistoryEntry[] {
  if (typeof raw !== "string") return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PaymentHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

export async function findDuplicateDocument(params: {
  subjectId: string;
  fileSha256: string;
}): Promise<{ id: string; fileName: string; createdAt: string } | null> {
  const res = await executeSql(
    `SELECT id, file_name, created_at
     FROM imported_documents
     WHERE subject_id = ? AND file_sha256 = ?
     LIMIT 1`,
    [params.subjectId, params.fileSha256]
  );

  const row = res.rows[0];
  if (!row) return null;

  return {
    id: asString(row.id),
    fileName: asString(row.file_name),
    createdAt: asString(row.created_at),
  };
}

export interface PersistImportedDocumentInput {
  subjectId: string;
  consentId: string;
  requesterHash: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  fileSha256: string;
  extractionMethod: ExtractionMethod;
  sourceType: DocumentSourceType;
  sourceLabel: string;
  documentIssuedAt: string | null;
  sourceUpdatedAt: string | null;
  reportPeriod: string;
  dniMatchStatus: DniMatchStatus;
  providerScaleLabel: string | null;
  providerScoreRaw: string | null;
  providerRatingRaw: string | null;
  availableCreditLines: number | null;
  extractedText: string | null;
  obligations: ExtractedObligationInput[];
}

export async function insertImportedDocumentWithObligations(
  input: PersistImportedDocumentInput
): Promise<{ documentId: string }> {
  return withTransaction(async (tx) => {
    const documentId = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    const encryptedText = input.extractedText
      ? encryptSensitive(input.extractedText.slice(0, 60_000))
      : null;

    await tx.execute({
      sql: `INSERT INTO imported_documents (
         id, subject_id, consent_id, requester_hash, file_name, mime_type,
         file_size_bytes, file_sha256, extraction_method, source_type,
         source_label, document_issued_at, source_updated_at, report_period,
         dni_match_status, provider_scale_label, provider_score_raw,
         provider_rating_raw, available_credit_lines, extracted_text_encrypted, created_at
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        documentId,
        input.subjectId,
        input.consentId,
        input.requesterHash,
        input.fileName,
        input.mimeType,
        input.fileSizeBytes,
        input.fileSha256,
        input.extractionMethod,
        input.sourceType,
        input.sourceLabel,
        input.documentIssuedAt,
        input.sourceUpdatedAt,
        input.reportPeriod,
        input.dniMatchStatus,
        input.providerScaleLabel,
        input.providerScoreRaw,
        input.providerRatingRaw,
        input.availableCreditLines,
        encryptedText,
        nowIso,
      ],
    });

    for (const ob of input.obligations) {
      const entity = canonicalizeEntity(ob.entityName);
      await tx.execute({
        sql: `INSERT INTO document_obligations (
           id, document_id, subject_id, entity_canonical_code, entity_name,
           credit_type, currency, original_amount, current_balance, overdue_amount,
           monthly_installment, status, contracted_at, due_at, days_overdue,
           sbs_classification, provider_rating_raw, provider_scale_raw,
           account_reference, source_reference, payment_history_json, created_at
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          crypto.randomUUID(),
          documentId,
          input.subjectId,
          entity.code,
          entity.displayName,
          ob.creditType,
          ob.currency,
          ob.originalAmount,
          ob.currentBalance,
          ob.overdueAmount,
          ob.monthlyInstallment,
          ob.status,
          ob.contractedAt,
          ob.dueAt,
          ob.daysOverdue,
          ob.sbsClassification,
          ob.providerRatingRaw,
          ob.providerScaleRaw,
          ob.accountReference,
          ob.sourceReference,
          JSON.stringify(ob.paymentHistory ?? []),
          nowIso,
        ],
      });
    }

    return { documentId };
  });
}

export async function listSubjectsForRequester(
  requesterHash: string
): Promise<
  Array<{
    subjectId: string;
    dniMasked: string;
    holderFullName: string | null;
    documentsCount: number;
    latestImportAt: string;
  }>
> {
  const res = await executeSql(
    `SELECT
       s.id AS subject_id,
       s.dni_last4,
       s.full_name_encrypted,
       COUNT(d.id) AS documents_count,
       MAX(d.created_at) AS latest_import_at
     FROM imported_documents d
     INNER JOIN credit_subjects s ON s.id = d.subject_id
     WHERE d.requester_hash = ?
     GROUP BY s.id, s.dni_last4, s.full_name_encrypted
     ORDER BY latest_import_at DESC`,
    [requesterHash]
  );

  return res.rows.map((r) => {
    const fullNameEnc = asNullableString(r.full_name_encrypted);
    return {
      subjectId: asString(r.subject_id),
      dniMasked: maskDni(asString(r.dni_last4)),
      holderFullName: fullNameEnc ? decryptSensitive(fullNameEnc) : null,
      documentsCount: asNumber(r.documents_count),
      latestImportAt: asString(r.latest_import_at),
    };
  });
}

export async function listDocumentsWithObligationsForSubject(params: {
  subjectId: string;
  requesterHash: string;
}): Promise<{
  subject: {
    id: string;
    dniMasked: string;
    holderFullName: string | null;
  } | null;
  documents: ImportedDocumentWithObligations[];
}> {
  const subjectRes = await executeSql(
    `SELECT id, dni_last4, full_name_encrypted
     FROM credit_subjects
     WHERE id = ?
     LIMIT 1`,
    [params.subjectId]
  );

  const subRow = subjectRes.rows[0];
  if (!subRow) {
    return { subject: null, documents: [] };
  }

  const fullNameEnc = asNullableString(subRow.full_name_encrypted);
  const subject = {
    id: asString(subRow.id),
    dniMasked: maskDni(asString(subRow.dni_last4)),
    holderFullName: fullNameEnc ? decryptSensitive(fullNameEnc) : null,
  };

  const docsRes = await executeSql(
    `SELECT *
     FROM imported_documents
     WHERE subject_id = ? AND requester_hash = ?
     ORDER BY report_period DESC, created_at DESC`,
    [params.subjectId, params.requesterHash]
  );

  if (docsRes.rows.length === 0) {
    return { subject, documents: [] };
  }

  const docIds = docsRes.rows.map((d) => asString(d.id));
  const placeholders = docIds.map(() => "?").join(", ");
  const obsRes = await executeSql(
    `SELECT *
     FROM document_obligations
     WHERE document_id IN (${placeholders})
     ORDER BY current_balance DESC, entity_name ASC`,
    docIds
  );

  const obsByDoc = new Map<string, DocumentObligationRecord[]>();
  for (const row of obsRes.rows) {
    const docId = asString(row.document_id);
    const list = obsByDoc.get(docId) ?? [];
    list.push({
      id: asString(row.id),
      documentId: docId,
      subjectId: asString(row.subject_id),
      entityCanonicalCode: asString(row.entity_canonical_code),
      entityName: asString(row.entity_name),
      creditType: asString(row.credit_type),
      currency: asString(row.currency) as "PEN" | "USD",
      originalAmount: asNullableNumber(row.original_amount),
      currentBalance: asNumber(row.current_balance),
      overdueAmount: asNullableNumber(row.overdue_amount),
      monthlyInstallment: asNullableNumber(row.monthly_installment),
      status: asString(row.status) as ObligationStatus,
      contractedAt: asNullableString(row.contracted_at),
      dueAt: asNullableString(row.due_at),
      daysOverdue: asNullableNumber(row.days_overdue),
      sbsClassification: asString(row.sbs_classification) as SbsClassification,
      providerRatingRaw: asNullableString(row.provider_rating_raw),
      providerScaleRaw: asNullableString(row.provider_scale_raw),
      accountReference: asNullableString(row.account_reference),
      sourceReference: asString(row.source_reference),
      paymentHistory: parsePaymentHistory(row.payment_history_json),
      createdAt: asString(row.created_at),
    });
    obsByDoc.set(docId, list);
  }

  const documents: ImportedDocumentWithObligations[] = docsRes.rows.map((d) => {
    const id = asString(d.id);
    const obligations = obsByDoc.get(id) ?? [];
    return {
      id,
      subjectId: asString(d.subject_id),
      consentId: asString(d.consent_id),
      fileName: asString(d.file_name),
      mimeType: asString(d.mime_type),
      fileSizeBytes: asNumber(d.file_size_bytes),
      fileSha256: asString(d.file_sha256),
      extractionMethod: asString(d.extraction_method) as ExtractionMethod,
      sourceType: asString(d.source_type) as DocumentSourceType,
      sourceLabel: asString(d.source_label),
      documentIssuedAt: asNullableString(d.document_issued_at),
      sourceUpdatedAt: asNullableString(d.source_updated_at),
      reportPeriod: asString(d.report_period),
      dniMatchStatus: asString(d.dni_match_status) as DniMatchStatus,
      providerScaleLabel: asNullableString(d.provider_scale_label),
      providerScoreRaw: asNullableString(d.provider_score_raw),
      providerRatingRaw: asNullableString(d.provider_rating_raw),
      availableCreditLines: asNullableNumber(d.available_credit_lines),
      obligationsCount: obligations.length,
      createdAt: asString(d.created_at),
      obligations,
    };
  });

  return { subject, documents };
}

export async function listDocumentsForRequester(
  requesterHash: string
): Promise<Array<ImportedDocumentRecord & { dniMasked: string }>> {
  const res = await executeSql(
    `SELECT
       d.*,
       s.dni_last4,
       (SELECT COUNT(*) FROM document_obligations o WHERE o.document_id = d.id) AS obligations_count
     FROM imported_documents d
     INNER JOIN credit_subjects s ON s.id = d.subject_id
     WHERE d.requester_hash = ?
     ORDER BY d.created_at DESC
     LIMIT 100`,
    [requesterHash]
  );

  return res.rows.map((d) => ({
    id: asString(d.id),
    subjectId: asString(d.subject_id),
    consentId: asString(d.consent_id),
    fileName: asString(d.file_name),
    mimeType: asString(d.mime_type),
    fileSizeBytes: asNumber(d.file_size_bytes),
    fileSha256: asString(d.file_sha256),
    extractionMethod: asString(d.extraction_method) as ExtractionMethod,
    sourceType: asString(d.source_type) as DocumentSourceType,
    sourceLabel: asString(d.source_label),
    documentIssuedAt: asNullableString(d.document_issued_at),
    sourceUpdatedAt: asNullableString(d.source_updated_at),
    reportPeriod: asString(d.report_period),
    dniMatchStatus: asString(d.dni_match_status) as DniMatchStatus,
    providerScaleLabel: asNullableString(d.provider_scale_label),
    providerScoreRaw: asNullableString(d.provider_score_raw),
    providerRatingRaw: asNullableString(d.provider_rating_raw),
    availableCreditLines: asNullableNumber(d.available_credit_lines),
    obligationsCount: asNumber(d.obligations_count),
    createdAt: asString(d.created_at),
    dniMasked: maskDni(asString(d.dni_last4)),
  }));
}

export async function deleteImportedDocument(params: {
  documentId: string;
  requesterHash: string;
}): Promise<boolean> {
  const res = await executeSql(
    `DELETE FROM imported_documents
     WHERE id = ? AND requester_hash = ?`,
    [params.documentId, params.requesterHash]
  );
  return res.rowsAffected > 0;
}
