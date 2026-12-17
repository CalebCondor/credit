import "server-only";
import { sha256Hex } from "@/lib/crypto";
import { serverEnv } from "@/lib/env";
import { getCurrentPeriod, maskDni } from "@/lib/format";
import { consumeRateLimit } from "@/lib/rate-limit";
import type { VisitorContext } from "@/lib/visitor";
import { insertAuditLog } from "@/repositories/audit.repository";
import {
  getConsolidatedReportById,
  getSubjectPeriodEvolution,
  persistCreditExecution,
} from "@/repositories/credit-reports.repository";
import {
  createConsent,
  findSubjectByDni,
  findValidConsentById,
  revokeConsent,
  upsertCreditSubject,
} from "@/repositories/subjects-consents.repository";
import {
  LEGAL_CONSENT_TEXT,
  LEGAL_CONSENT_VERSION,
  type ExecuteCreditQueryInput,
  type GrantConsentInput,
} from "@/schemas/credit.schema";
import type {
  ConsolidatedReportDetail,
  CreditQueryStatus,
  PeriodComparison,
  PeriodEvolutionPoint,
  ProviderCode,
  ProviderSnapshotResult,
} from "@/types/credit";
import {
  computePeriodComparison,
  consolidateProviderSnapshots,
} from "./consolidation.service";
import { getProviderAdapter } from "./providers/registry";
import {
  parseOfficialSbsPdfBuffer,
  parseStructuredTitularJson,
} from "./report-ingestion.service";

export class CreditServiceError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(message: string, statusCode = 400, code = "BAD_REQUEST") {
    super(message);
    this.name = "CreditServiceError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

async function enforceQueryRateLimits(visitor: VisitorContext): Promise<void> {
  const [hourlyVisitor, dailyVisitor, hourlyIp] = await Promise.all([
    consumeRateLimit({
      bucketKey: `credit_query:hour:visitor:${visitor.requesterHash}`,
      limit: serverEnv.rateLimitQueriesPerHour,
      windowSeconds: 3600,
    }),
    consumeRateLimit({
      bucketKey: `credit_query:day:visitor:${visitor.requesterHash}`,
      limit: serverEnv.rateLimitQueriesPerDay,
      windowSeconds: 86_400,
    }),
    consumeRateLimit({
      bucketKey: `credit_query:hour:ip:${visitor.ipHash}`,
      limit: serverEnv.rateLimitQueriesPerHour * 2,
      windowSeconds: 3600,
    }),
  ]);

  if (!hourlyVisitor.allowed || !dailyVisitor.allowed || !hourlyIp.allowed) {
    await insertAuditLog({
      requesterHash: visitor.requesterHash,
      action: "CREDIT_QUERY_RATE_LIMITED",
      resourceType: "credit_query",
      outcome: "RATE_LIMITED",
      ipHash: visitor.ipHash,
      userAgent: visitor.userAgent.slice(0, 300),
      metadata: {
        hourlyRemaining: hourlyVisitor.remaining,
        dailyRemaining: dailyVisitor.remaining,
      },
    });
    throw new CreditServiceError(
      "Se alcanzó el límite de consultas permitidas para proteger contra barridos masivos de DNI. Intenta nuevamente más tarde.",
      429,
      "RATE_LIMITED"
    );
  }
}

export async function grantTitularConsent(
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
    scope: input.scope,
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
    metadata: {
      version: LEGAL_CONSENT_VERSION,
      scope: input.scope,
      expiresAt: consent.expiresAt,
    },
  });

  return {
    consent,
    subject,
  };
}

export async function revokeTitularConsent(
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

export async function executeAuthorizedCreditQuery(
  visitor: VisitorContext,
  input: ExecuteCreditQueryInput
): Promise<{
  queryId: string;
  reportId: string;
  status: CreditQueryStatus;
  summaryMessage: string;
}> {
  await enforceQueryRateLimits(visitor);

  const subject = await findSubjectByDni(input.dni);
  if (!subject) {
    await insertAuditLog({
      requesterHash: visitor.requesterHash,
      action: "CREDIT_QUERY_BLOCKED_NO_SUBJECT",
      resourceType: "credit_query",
      outcome: "DENIED",
      ipHash: visitor.ipHash,
      userAgent: visitor.userAgent.slice(0, 300),
    });
    throw new CreditServiceError(
      "No existe una autorización registrada para el DNI ingresado. Acepta el consentimiento expreso del titular (Ley N.° 29733).",
      403,
      "CONSENT_REQUIRED"
    );
  }

  const consent = await findValidConsentById({
    consentId: input.consentId,
    subjectId: subject.id,
    requesterHash: visitor.requesterHash,
  });

  if (!consent) {
    await insertAuditLog({
      requesterHash: visitor.requesterHash,
      subjectId: subject.id,
      action: "CREDIT_QUERY_BLOCKED_INVALID_CONSENT",
      resourceType: "credit_query",
      resourceId: input.consentId,
      outcome: "DENIED",
      ipHash: visitor.ipHash,
      userAgent: visitor.userAgent.slice(0, 300),
    });
    throw new CreditServiceError(
      "El consentimiento del titular no existe, fue revocado o expiró. No se permiten consultas sin autorización vigente (Ley N.° 29733).",
      403,
      "CONSENT_INVALID"
    );
  }

  const unauthorizedProviders = input.providers.filter(
    (p) => !consent.scope.includes(p)
  );
  if (unauthorizedProviders.length > 0) {
    throw new CreditServiceError(
      `Las siguientes fuentes no están incluidas en el alcance del consentimiento: ${unauthorizedProviders.join(", ")}.`,
      403,
      "SCOPE_EXCEEDED"
    );
  }

  const reportPeriod = input.reportPeriod ?? getCurrentPeriod();

  const snapshots: ProviderSnapshotResult[] = await Promise.all(
    input.providers.map(async (providerCode) => {
      const adapter = getProviderAdapter(providerCode);
      if (!adapter) {
        return {
          providerCode,
          providerName: providerCode,
          dataOrigin: "PRIVATE",
          status: "ERROR",
          reportPeriod,
          sourceUpdatedAt: null,
          providerScaleLabel: null,
          providerScoreRaw: null,
          providerRatingRaw: null,
          availableCreditLines: 0,
          obligations: [],
          errorMessage: `Adaptador ${providerCode} no registrado.`,
        } satisfies ProviderSnapshotResult;
      }

      return adapter.fetchByDni({
        dni: input.dni,
        consentId: consent.id,
        reportPeriod,
      });
    })
  );

  const verifiedSnapshot = snapshots.find(
    (s) => s.status === "SUCCESS" && s.holderFullName
  );
  if (verifiedSnapshot) {
    await upsertCreditSubject({
      dni: input.dni,
      fullName: verifiedSnapshot.holderFullName,
      sbsCode: verifiedSnapshot.sbsCode,
      identityVerifiedSource: verifiedSnapshot.providerCode,
    });
  }

  const providersSucceeded = snapshots
    .filter((s) => s.status === "SUCCESS" || s.status === "NO_DATA")
    .map((s) => s.providerCode);
  const providersUnconfigured = snapshots
    .filter((s) => s.status === "NOT_CONFIGURED")
    .map((s) => s.providerCode);
  const providersFailed = snapshots
    .filter((s) => s.status === "ERROR" || s.status === "UNAUTHORIZED")
    .map((s) => s.providerCode);

  let status: CreditQueryStatus = "COMPLETED";
  let summaryMessage =
    "Consulta ejecutada y consolidada correctamente con fuentes autorizadas.";

  if (
    providersSucceeded.length === 0 &&
    providersUnconfigured.length === snapshots.length
  ) {
    status = "NO_CONFIGURED_PROVIDERS";
    summaryMessage =
      "Ninguna central seleccionada cuenta aún con credenciales B2B configuradas en el servidor. No se simularon datos. Puedes configurar tus convenios en .env.local o cargar tu Reporte de Deudas oficial SBS (PDF o JSON).";
  } else if (providersSucceeded.length === 0) {
    status = "FAILED";
    summaryMessage =
      "Las fuentes consultadas devolvieron errores o credenciales no autorizadas. Revisa el detalle de proveedores.";
  } else if (providersUnconfigured.length > 0 || providersFailed.length > 0) {
    status = "PARTIAL";
    summaryMessage = `Consolidación parcial completada (${providersSucceeded.length} fuente(s) activa(s), ${providersUnconfigured.length} sin configurar, ${providersFailed.length} con error).`;
  }

  const consolidated = consolidateProviderSnapshots(snapshots);

  const persisted = await persistCreditExecution({
    subjectId: subject.id,
    consentId: consent.id,
    requesterHash: visitor.requesterHash,
    reportPeriod,
    queryMode: "LIVE_ADAPTERS",
    status,
    providersRequested: input.providers,
    providersSucceeded,
    providersUnconfigured,
    providersFailed,
    summaryMessage,
    snapshots,
    consolidated,
  });

  await insertAuditLog({
    requesterHash: visitor.requesterHash,
    subjectId: subject.id,
    action: "CREDIT_QUERY_EXECUTED",
    resourceType: "consolidated_report",
    resourceId: persisted.reportId,
    outcome: "SUCCESS",
    ipHash: visitor.ipHash,
    userAgent: visitor.userAgent.slice(0, 300),
    metadata: {
      queryId: persisted.queryId,
      status,
      providersRequested: input.providers,
      providersSucceeded,
      providersUnconfigured,
      obligationsCount: consolidated.obligations.length,
    },
  });

  return {
    queryId: persisted.queryId,
    reportId: persisted.reportId,
    status,
    summaryMessage,
  };
}

export async function ingestTitularOfficialReport(params: {
  visitor: VisitorContext;
  dni: string;
  consentId: string;
  reportPeriod?: string;
  mode: "SBS_PDF" | "STRUCTURED_JSON";
  pdfBuffer?: Uint8Array;
  jsonPayload?: unknown;
}): Promise<{
  queryId: string;
  reportId: string;
  obligationsCount: number;
  discrepanciesCount: number;
}> {
  await enforceQueryRateLimits(params.visitor);

  const subject = await findSubjectByDni(params.dni);
  if (!subject) {
    throw new CreditServiceError(
      "Registra primero el consentimiento expreso del titular (Ley N.° 29733) antes de cargar un reporte.",
      403,
      "CONSENT_REQUIRED"
    );
  }

  const consent = await findValidConsentById({
    consentId: params.consentId,
    subjectId: subject.id,
    requesterHash: params.visitor.requesterHash,
  });

  if (!consent) {
    throw new CreditServiceError(
      "El consentimiento del titular no es válido o expiró.",
      403,
      "CONSENT_INVALID"
    );
  }

  let snapshots: ProviderSnapshotResult[] = [];
  let reportPeriod = params.reportPeriod ?? getCurrentPeriod();
  let holderFullName: string | null = null;
  let sbsCode: string | null = null;

  if (params.mode === "SBS_PDF") {
    if (!params.pdfBuffer || params.pdfBuffer.byteLength === 0) {
      throw new CreditServiceError("Debes adjuntar un archivo PDF válido.");
    }
    const parsedPdf = await parseOfficialSbsPdfBuffer({
      buffer: params.pdfBuffer,
      expectedDni: params.dni,
      fallbackPeriod: reportPeriod,
    });
    snapshots = [parsedPdf.snapshot];
    reportPeriod = parsedPdf.snapshot.reportPeriod;
    holderFullName = parsedPdf.snapshot.holderFullName ?? null;
    sbsCode = parsedPdf.snapshot.sbsCode ?? null;
  } else {
    const parsedJson = parseStructuredTitularJson(params.jsonPayload);
    if (parsedJson.payload.dni !== params.dni) {
      throw new CreditServiceError(
        "El DNI del archivo JSON no coincide con el DNI autorizado en el consentimiento.",
        400,
        "DNI_MISMATCH"
      );
    }
    snapshots = parsedJson.snapshots;
    reportPeriod = parsedJson.snapshots[0]?.reportPeriod ?? reportPeriod;
    holderFullName = parsedJson.payload.holderFullName ?? null;
    sbsCode = parsedJson.payload.sbsCode ?? null;
  }

  if (holderFullName || sbsCode) {
    await upsertCreditSubject({
      dni: params.dni,
      fullName: holderFullName,
      sbsCode,
      identityVerifiedSource:
        params.mode === "SBS_PDF" ? "TITULAR_SBS_PDF" : "TITULAR_JSON_REPORT",
    });
  }

  const consolidated = consolidateProviderSnapshots(snapshots);
  const providersRequested: ProviderCode[] = snapshots.map((s) => s.providerCode);

  const persisted = await persistCreditExecution({
    subjectId: subject.id,
    consentId: consent.id,
    requesterHash: params.visitor.requesterHash,
    reportPeriod,
    queryMode: "TITULAR_INGESTION",
    status: "COMPLETED",
    providersRequested,
    providersSucceeded: providersRequested,
    providersUnconfigured: [],
    providersFailed: [],
    summaryMessage: `Reporte real aportado por el titular consolidado (${snapshots.length} fuente(s), ${consolidated.obligations.length} obligación(es), ${consolidated.deduplicatedCount} duplicado(s) depurado(s)).`,
    snapshots,
    consolidated,
  });

  await insertAuditLog({
    requesterHash: params.visitor.requesterHash,
    subjectId: subject.id,
    action: "TITULAR_REPORT_INGESTED",
    resourceType: "consolidated_report",
    resourceId: persisted.reportId,
    outcome: "SUCCESS",
    ipHash: params.visitor.ipHash,
    userAgent: params.visitor.userAgent.slice(0, 300),
    metadata: {
      mode: params.mode,
      reportPeriod,
      obligationsCount: consolidated.obligations.length,
      deduplicatedCount: consolidated.deduplicatedCount,
      discrepanciesCount: consolidated.discrepancies.length,
    },
  });

  return {
    queryId: persisted.queryId,
    reportId: persisted.reportId,
    obligationsCount: consolidated.obligations.length,
    discrepanciesCount: consolidated.discrepancies.length,
  };
}

export async function getReportDashboardBundle(params: {
  reportId: string;
  requesterHash: string;
}): Promise<{
  report: ConsolidatedReportDetail;
  evolution: PeriodEvolutionPoint[];
  comparison: PeriodComparison | null;
} | null> {
  const report = await getConsolidatedReportById({
    reportId: params.reportId,
    requesterHash: params.requesterHash,
  });

  if (!report) return null;

  const evolution = await getSubjectPeriodEvolution(report.subjectId);
  const comparison = computePeriodComparison(evolution);

  return { report, evolution, comparison };
}
