import "server-only";
import crypto from "node:crypto";
import { sha256Hex } from "@/lib/crypto";
import { serverEnv } from "@/lib/env";
import { DOCUMENT_SOURCE_META, getCurrentPeriod, maskDni } from "@/lib/format";
import { consumeRateLimit } from "@/lib/rate-limit";
import type { VisitorContext } from "@/lib/visitor";
import { insertAuditLog } from "@/repositories/audit.repository";
import {
  deleteImportedDocument,
  findDuplicateDocument,
  insertImportedDocumentWithObligations,
  listDocumentsWithObligationsForSubject,
  listSubjectsForRequester,
} from "@/repositories/documents.repository";
import {
  createConsent,
  revokeConsent,
  upsertCreditSubject,
} from "@/repositories/subjects-consents.repository";
import {
  LEGAL_CONSENT_TEXT,
  LEGAL_CONSENT_VERSION,
  type GrantConsentInput,
  type ManualDocumentImportInput,
} from "@/schemas/credit.schema";
import type {
  DocumentSourceType,
  PersonalDashboardBundle,
} from "@/types/credit";
import { consolidatePersonalDocuments } from "./consolidation.service";
import {
  parseFinancialDocumentText,
  parseUploadedPdfOrImage,
} from "./document-parser.service";

export class PersonalCreditError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(message: string, statusCode = 400, code = "BAD_REQUEST") {
    super(message);
    this.name = "PersonalCreditError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

async function enforceImportRateLimits(visitor: VisitorContext): Promise<void> {
  const [hourly, daily] = await Promise.all([
    consumeRateLimit({
      bucketKey: `doc_import:hour:${visitor.requesterHash}`,
      limit: serverEnv.rateLimitUploadsPerHour,
      windowSeconds: 3600,
    }),
    consumeRateLimit({
      bucketKey: `doc_import:day:${visitor.ipHash}`,
      limit: serverEnv.rateLimitUploadsPerDay,
      windowSeconds: 86_400,
    }),
  ]);

  if (!hourly.allowed || !daily.allowed) {
    await insertAuditLog({
      requesterHash: visitor.requesterHash,
      action: "DOCUMENT_IMPORT_RATE_LIMITED",
      resourceType: "imported_document",
      outcome: "RATE_LIMITED",
      ipHash: visitor.ipHash,
      userAgent: visitor.userAgent.slice(0, 300),
    });
    throw new PersonalCreditError(
      "Se alcanzó el límite temporal de carga de documentos. Intenta nuevamente más tarde.",
      429,
      "RATE_LIMITED"
    );
  }
}

export async function grantPersonalConsent(
  visitor: VisitorContext,
  input: GrantConsentInput
) {
  const displayName =
    input.holderFullName?.trim() || `Titular DNI ${maskDni(input.dni)}`;

  const subject = await upsertCreditSubject({
    dni: input.dni,
    fullName: input.holderFullName?.trim() || null,
  });

  const expiresAt = new Date(
    Date.now() + serverEnv.consentValidityHours * 3600 * 1000
  );

  const consent = await createConsent({
    subjectId: subject.id,
    requesterHash: visitor.requesterHash,
    holderFullName: displayName,
    purpose: input.purpose,
    scope: ["PERSONAL_DOCUMENTS"],
    consentVersion: LEGAL_CONSENT_VERSION,
    legalTextHash: sha256Hex(LEGAL_CONSENT_TEXT),
    ipHash: visitor.ipHash,
    userAgent: visitor.userAgent.slice(0, 300),
    expiresAt,
  });

  await insertAuditLog({
    requesterHash: visitor.requesterHash,
    subjectId: subject.id,
    action: "CONSENT_GRANTED",
    resourceType: "consent",
    resourceId: consent.id,
    outcome: "SUCCESS",
    ipHash: visitor.ipHash,
    userAgent: visitor.userAgent.slice(0, 300),
    metadata: { version: LEGAL_CONSENT_VERSION },
  });

  return { consent, subject };
}

export async function revokePersonalConsent(
  visitor: VisitorContext,
  params: { consentId: string; reason: string }
): Promise<boolean> {
  const revoked = await revokeConsent({
    consentId: params.consentId,
    requesterHash: visitor.requesterHash,
    reason: params.reason,
  });

  await insertAuditLog({
    requesterHash: visitor.requesterHash,
    action: "CONSENT_REVOKED",
    resourceType: "consent",
    resourceId: params.consentId,
    outcome: revoked ? "SUCCESS" : "DENIED",
    ipHash: visitor.ipHash,
    userAgent: visitor.userAgent.slice(0, 300),
    metadata: { reason: params.reason },
  });

  return revoked;
}

export async function importPersonalDocumentFile(params: {
  visitor: VisitorContext;
  dni: string;
  holderFullName?: string;
  reportPeriod?: string;
  sourceOverride?: DocumentSourceType | null;
  fileName: string;
  mimeType: string;
  buffer: Uint8Array;
}) {
  await enforceImportRateLimits(params.visitor);

  const { consent, subject } = await grantPersonalConsent(params.visitor, {
    dni: params.dni,
    holderFullName: params.holderFullName ?? "",
    purpose: "Importación y consolidación personal de documento crediticio propio",
    acceptedTerms: true,
  });

  const fileSha256 = crypto
    .createHash("sha256")
    .update(params.buffer)
    .digest("hex");

  const duplicate = await findDuplicateDocument({
    subjectId: subject.id,
    fileSha256,
  });
  if (duplicate) {
    await insertAuditLog({
      requesterHash: params.visitor.requesterHash,
      subjectId: subject.id,
      action: "DOCUMENT_DUPLICATE_REJECTED",
      resourceType: "imported_document",
      resourceId: duplicate.id,
      outcome: "DENIED",
      ipHash: params.visitor.ipHash,
      userAgent: params.visitor.userAgent.slice(0, 300),
      metadata: { fileName: params.fileName, duplicateOf: duplicate.fileName },
    });
    throw new PersonalCreditError(
      `Documento duplicado detectado: este mismo archivo ya fue importado anteriormente como "${duplicate.fileName}". No se registró dos veces para evitar duplicación de deudas.`,
      409,
      "DOCUMENT_DUPLICATE"
    );
  }

  const parsed = await parseUploadedPdfOrImage({
    buffer: params.buffer,
    fileName: params.fileName,
    mimeType: params.mimeType,
    expectedDni: params.dni,
    fallbackPeriod: params.reportPeriod ?? getCurrentPeriod(),
    sourceOverride: params.sourceOverride,
  });

  if (parsed.holderFullName || parsed.sbsCode) {
    await upsertCreditSubject({
      dni: params.dni,
      fullName: parsed.holderFullName,
      sbsCode: parsed.sbsCode,
      identityVerifiedSource: parsed.sourceType,
    });
  }

  const { documentId } = await insertImportedDocumentWithObligations({
    subjectId: subject.id,
    consentId: consent.id,
    requesterHash: params.visitor.requesterHash,
    fileName: params.fileName,
    mimeType: params.mimeType,
    fileSizeBytes: params.buffer.byteLength,
    fileSha256,
    extractionMethod: parsed.extractionMethod,
    sourceType: parsed.sourceType,
    sourceLabel: parsed.sourceLabel,
    documentIssuedAt: parsed.documentIssuedAt,
    sourceUpdatedAt: parsed.sourceUpdatedAt,
    reportPeriod: parsed.reportPeriod,
    dniMatchStatus: parsed.dniMatchStatus,
    providerScaleLabel: parsed.providerScaleLabel,
    providerScoreRaw: parsed.providerScoreRaw,
    providerRatingRaw: parsed.providerRatingRaw,
    availableCreditLines: parsed.availableCreditLines,
    extractedText: parsed.extractedText,
    obligations: parsed.obligations,
  });

  await insertAuditLog({
    requesterHash: params.visitor.requesterHash,
    subjectId: subject.id,
    action: "DOCUMENT_IMPORTED",
    resourceType: "imported_document",
    resourceId: documentId,
    outcome: "SUCCESS",
    ipHash: params.visitor.ipHash,
    userAgent: params.visitor.userAgent.slice(0, 300),
    metadata: {
      sourceType: parsed.sourceType,
      extractionMethod: parsed.extractionMethod,
      obligationsCount: parsed.obligations.length,
      dniMatchStatus: parsed.dniMatchStatus,
      reportPeriod: parsed.reportPeriod,
    },
  });

  return {
    documentId,
    subjectId: subject.id,
    sourceType: parsed.sourceType,
    sourceLabel: parsed.sourceLabel,
    extractionMethod: parsed.extractionMethod,
    dniMatchStatus: parsed.dniMatchStatus,
    obligationsCount: parsed.obligations.length,
    reportPeriod: parsed.reportPeriod,
  };
}

export async function importPersonalCopiedText(params: {
  visitor: VisitorContext;
  dni: string;
  holderFullName?: string;
  reportPeriod?: string;
  sourceOverride?: DocumentSourceType | null;
  text: string;
}) {
  await enforceImportRateLimits(params.visitor);

  const { consent, subject } = await grantPersonalConsent(params.visitor, {
    dni: params.dni,
    holderFullName: params.holderFullName ?? "",
    purpose: "Importación de texto copiado de reporte financiero propio",
    acceptedTerms: true,
  });

  const normalizedText = params.text.trim();
  const fileSha256 = sha256Hex(`COPIED_TEXT:${normalizedText}`);
  const duplicate = await findDuplicateDocument({
    subjectId: subject.id,
    fileSha256,
  });
  if (duplicate) {
    throw new PersonalCreditError(
      `Este mismo contenido ya fue importado anteriormente ("${duplicate.fileName}").`,
      409,
      "DOCUMENT_DUPLICATE"
    );
  }

  const fileName = `texto-reporte-${params.reportPeriod ?? getCurrentPeriod()}.txt`;
  const parsed = parseFinancialDocumentText({
    fullText: normalizedText,
    fileName,
    expectedDni: params.dni,
    fallbackPeriod: params.reportPeriod ?? getCurrentPeriod(),
    extractionMethod: "COPIED_TEXT",
    sourceOverride: params.sourceOverride,
  });

  if (parsed.holderFullName || parsed.sbsCode) {
    await upsertCreditSubject({
      dni: params.dni,
      fullName: parsed.holderFullName,
      sbsCode: parsed.sbsCode,
      identityVerifiedSource: parsed.sourceType,
    });
  }

  const { documentId } = await insertImportedDocumentWithObligations({
    subjectId: subject.id,
    consentId: consent.id,
    requesterHash: params.visitor.requesterHash,
    fileName,
    mimeType: "text/plain",
    fileSizeBytes: Buffer.byteLength(normalizedText, "utf8"),
    fileSha256,
    extractionMethod: "COPIED_TEXT",
    sourceType: parsed.sourceType,
    sourceLabel: parsed.sourceLabel,
    documentIssuedAt: parsed.documentIssuedAt,
    sourceUpdatedAt: parsed.sourceUpdatedAt,
    reportPeriod: parsed.reportPeriod,
    dniMatchStatus: parsed.dniMatchStatus,
    providerScaleLabel: parsed.providerScaleLabel,
    providerScoreRaw: parsed.providerScoreRaw,
    providerRatingRaw: parsed.providerRatingRaw,
    availableCreditLines: parsed.availableCreditLines,
    extractedText: parsed.extractedText,
    obligations: parsed.obligations,
  });

  await insertAuditLog({
    requesterHash: params.visitor.requesterHash,
    subjectId: subject.id,
    action: "DOCUMENT_TEXT_IMPORTED",
    resourceType: "imported_document",
    resourceId: documentId,
    outcome: "SUCCESS",
    ipHash: params.visitor.ipHash,
    userAgent: params.visitor.userAgent.slice(0, 300),
    metadata: {
      sourceType: parsed.sourceType,
      obligationsCount: parsed.obligations.length,
    },
  });

  return {
    documentId,
    subjectId: subject.id,
    sourceType: parsed.sourceType,
    sourceLabel: parsed.sourceLabel,
    obligationsCount: parsed.obligations.length,
  };
}

export async function importPersonalManualDocument(
  visitor: VisitorContext,
  input: ManualDocumentImportInput
) {
  await enforceImportRateLimits(visitor);

  const { consent, subject } = await grantPersonalConsent(visitor, {
    dni: input.dni,
    holderFullName: input.holderFullName ?? "",
    purpose: "Registro manual de obligaciones desde documento propio del titular",
    acceptedTerms: true,
  });

  const sourceLabel =
    input.sourceLabel?.trim() || DOCUMENT_SOURCE_META[input.sourceType].label;
  const canonicalPayload = JSON.stringify({
    sourceType: input.sourceType,
    reportPeriod: input.reportPeriod,
    documentIssuedAt: input.documentIssuedAt,
    obligations: input.obligations,
  });
  const fileSha256 = sha256Hex(`MANUAL:${canonicalPayload}`);

  const duplicate = await findDuplicateDocument({
    subjectId: subject.id,
    fileSha256,
  });
  if (duplicate) {
    throw new PersonalCreditError(
      "Este registro exacto ya fue guardado anteriormente para tu DNI.",
      409,
      "DOCUMENT_DUPLICATE"
    );
  }

  const fileName = `registro-${input.sourceType.toLowerCase()}-${input.reportPeriod}.manual`;

  const { documentId } = await insertImportedDocumentWithObligations({
    subjectId: subject.id,
    consentId: consent.id,
    requesterHash: visitor.requesterHash,
    fileName,
    mimeType: "application/x-manual-record",
    fileSizeBytes: Buffer.byteLength(canonicalPayload, "utf8"),
    fileSha256,
    extractionMethod: "MANUAL_FORM",
    sourceType: input.sourceType,
    sourceLabel,
    documentIssuedAt: input.documentIssuedAt,
    sourceUpdatedAt: input.documentIssuedAt
      ? `${input.documentIssuedAt}T00:00:00.000Z`
      : null,
    reportPeriod: input.reportPeriod,
    dniMatchStatus: "DECLARED_MANUAL",
    providerScaleLabel: sourceLabel,
    providerScoreRaw: input.providerScoreRaw,
    providerRatingRaw: input.providerRatingRaw,
    availableCreditLines: input.availableCreditLines,
    extractedText: null,
    obligations: input.obligations.map((ob, idx) => ({
      ...ob,
      providerScaleRaw: sourceLabel,
      sourceReference: `${sourceLabel} (${input.reportPeriod}) · Ítem ${idx + 1}`,
      paymentHistory: [],
    })),
  });

  await insertAuditLog({
    requesterHash: visitor.requesterHash,
    subjectId: subject.id,
    action: "DOCUMENT_MANUAL_RECORDED",
    resourceType: "imported_document",
    resourceId: documentId,
    outcome: "SUCCESS",
    ipHash: visitor.ipHash,
    userAgent: visitor.userAgent.slice(0, 300),
    metadata: {
      sourceType: input.sourceType,
      obligationsCount: input.obligations.length,
    },
  });

  return {
    documentId,
    subjectId: subject.id,
    sourceType: input.sourceType,
    sourceLabel,
    obligationsCount: input.obligations.length,
  };
}

export async function removePersonalDocument(
  visitor: VisitorContext,
  documentId: string
): Promise<boolean> {
  const deleted = await deleteImportedDocument({
    documentId,
    requesterHash: visitor.requesterHash,
  });

  await insertAuditLog({
    requesterHash: visitor.requesterHash,
    action: "DOCUMENT_DELETED",
    resourceType: "imported_document",
    resourceId: documentId,
    outcome: deleted ? "SUCCESS" : "DENIED",
    ipHash: visitor.ipHash,
    userAgent: visitor.userAgent.slice(0, 300),
  });

  return deleted;
}

export async function getPersonalDashboardData(params: {
  requesterHash: string;
  subjectId?: string;
}): Promise<{
  bundle: PersonalDashboardBundle | null;
  subjects: Awaited<ReturnType<typeof listSubjectsForRequester>>;
}> {
  const subjects = await listSubjectsForRequester(params.requesterHash);
  const targetSubjectId = params.subjectId ?? subjects[0]?.subjectId;

  if (!targetSubjectId) {
    return { bundle: null, subjects };
  }

  const { subject, documents } = await listDocumentsWithObligationsForSubject({
    subjectId: targetSubjectId,
    requesterHash: params.requesterHash,
  });

  if (!subject || documents.length === 0) {
    return { bundle: null, subjects };
  }

  const bundle = consolidatePersonalDocuments({
    subjectId: subject.id,
    dniMasked: subject.dniMasked,
    holderFullName: subject.holderFullName,
    documents,
  });

  return { bundle, subjects };
}
