export type UserRole = "USER" | "ANALYST" | "ADMIN";

export type SbsClassification =
  | "NORMAL"
  | "CPP"
  | "DEFICIENTE"
  | "DUDOSO"
  | "PERDIDA"
  | "SIN_CALIFICACION";

export type CreditHealthBand =
  | "EXCELENTE"
  | "BUENA"
  | "MODERADA"
  | "RIESGO_ALTO"
  | "CRITICA"
  | "SIN_DATOS";

export type DataOrigin = "OFFICIAL" | "PRIVATE" | "HISTORICAL";

export type ObligationStatus =
  | "VIGENTE"
  | "VENCIDO"
  | "REFINANCIADO"
  | "JUDICIAL"
  | "CASTIGADO"
  | "CANCELADO";

export type PaymentStatus =
  | "PUNTUAL"
  | "ATRASO_LEVE"
  | "MOROSO"
  | "REFINANCIADO"
  | "CANCELADO"
  | "SIN_REPORTE";

export type ProviderCode =
  | "SBS_OFFICIAL"
  | "EQUIFAX_INFOCORP"
  | "SENTINEL_EXPERIAN"
  | "XCHANGE_CCL"
  | "RENIEC_IDENTITY"
  | "TITULAR_SBS_PDF"
  | "TITULAR_JSON_REPORT";

export type ProviderStatus =
  | "SUCCESS"
  | "NOT_CONFIGURED"
  | "ERROR"
  | "NO_DATA"
  | "UNAUTHORIZED";

export type QueryMode = "LIVE_ADAPTERS" | "TITULAR_INGESTION" | "HYBRID";

export type CreditQueryStatus =
  | "COMPLETED"
  | "PARTIAL"
  | "NO_CONFIGURED_PROVIDERS"
  | "FAILED";

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
}

export interface ProviderMetadata {
  code: ProviderCode;
  name: string;
  shortName: string;
  category: "PUBLIC_REGULATOR" | "CEPIR_PRIVATE" | "IDENTITY_KYC" | "TITULAR_DOCUMENT";
  dataOrigin: DataOrigin;
  configured: boolean;
  accessModel: string;
  legalBasis: string;
  requiredEnvVars: string[];
  notes: string;
}

export interface PaymentHistoryEntryInput {
  period: string; // YYYY-MM
  sbsClassification: SbsClassification;
  daysOverdue: number;
  balance: number;
  paymentStatus: PaymentStatus;
}

export interface ProviderObligationInput {
  entityName: string;
  creditType: string;
  currency: "PEN" | "USD";
  originalAmount: number | null;
  currentBalance: number;
  overdueAmount: number;
  monthlyInstallment: number | null;
  status: ObligationStatus;
  contractedAt: string | null; // YYYY-MM-DD
  dueAt: string | null; // YYYY-MM-DD
  daysOverdue: number;
  sbsClassification: SbsClassification;
  providerRatingRaw: string | null;
  providerScaleRaw: string | null;
  accountReference?: string | null;
  paymentHistory?: PaymentHistoryEntryInput[];
}

export interface ProviderSnapshotResult {
  providerCode: ProviderCode;
  providerName: string;
  dataOrigin: DataOrigin;
  status: ProviderStatus;
  reportPeriod: string;
  sourceUpdatedAt: string | null;
  providerScaleLabel: string | null;
  providerScoreRaw: string | null;
  providerRatingRaw: string | null;
  holderFullName?: string | null;
  sbsCode?: string | null;
  availableCreditLines: number;
  obligations: ProviderObligationInput[];
  rawPayload?: Record<string, unknown> | null;
  errorMessage?: string | null;
}

export interface ConsolidatedObligation {
  id?: string;
  dedupKey: string;
  entityCanonicalCode: string;
  entityName: string;
  creditType: string;
  currency: "PEN" | "USD";
  originalAmount: number | null;
  currentBalance: number;
  overdueAmount: number;
  monthlyInstallment: number | null;
  status: ObligationStatus;
  contractedAt: string | null;
  dueAt: string | null;
  daysOverdue: number;
  sbsClassification: SbsClassification;
  providerRatingRaw: string | null;
  providerScaleRaw: string | null;
  primaryProviderCode: ProviderCode;
  contributingProviders: ProviderCode[];
  dataOrigin: DataOrigin;
  sourceUpdatedAt: string | null;
  paymentHistory: Array<
    PaymentHistoryEntryInput & { sourceProviderCode: ProviderCode }
  >;
}

export interface ReportDiscrepancy {
  id?: string;
  dedupKey: string;
  entityName: string;
  fieldName: string;
  severity: "LOW" | "MEDIUM" | "HIGH";
  providerACode: ProviderCode;
  providerAValue: string;
  providerBCode: ProviderCode;
  providerBValue: string;
  resolutionNote: string;
}

export interface ConsolidatedReportSummary {
  id: string;
  queryId: string;
  subjectId: string;
  dniMasked: string;
  holderFullName: string | null;
  reportPeriod: string;
  currency: string;
  totalDebt: number;
  overdueDebt: number;
  refinancedDebt: number;
  availableCreditLines: number;
  entitiesCount: number;
  activeCreditsCount: number;
  closedCreditsCount: number;
  maxDaysOverdue: number;
  worstSbsClassification: SbsClassification;
  healthScore: number;
  healthBand: CreditHealthBand;
  deduplicatedCount: number;
  discrepanciesCount: number;
  lastSourceUpdate: string | null;
  generatedAt: string;
}

export interface ConsolidatedReportDetail extends ConsolidatedReportSummary {
  queryStatus: CreditQueryStatus;
  queryMode: QueryMode;
  summaryMessage: string | null;
  snapshots: Array<{
    id: string;
    providerCode: ProviderCode;
    providerName: string;
    dataOrigin: DataOrigin;
    status: ProviderStatus;
    providerScaleLabel: string | null;
    providerScoreRaw: string | null;
    providerRatingRaw: string | null;
    sourceUpdatedAt: string | null;
    errorMessage: string | null;
  }>;
  obligations: ConsolidatedObligation[];
  discrepancies: ReportDiscrepancy[];
  alerts: Array<{
    severity: "INFO" | "WARNING" | "CRITICAL";
    title: string;
    description: string;
  }>;
}

export interface PeriodEvolutionPoint {
  reportPeriod: string;
  totalDebt: number;
  overdueDebt: number;
  refinancedDebt: number;
  activeCreditsCount: number;
  closedCreditsCount: number;
  healthScore: number;
  worstSbsClassification: SbsClassification;
}

export interface PeriodComparison {
  currentPeriod: string;
  previousPeriod: string;
  totalDebtDelta: number;
  totalDebtDeltaPct: number | null;
  overdueDebtDelta: number;
  activeCreditsDelta: number;
  healthScoreDelta: number;
}

export interface CreditQueryListItem {
  id: string;
  reportId: string | null;
  subjectId: string;
  dniMasked: string;
  holderFullName: string | null;
  reportPeriod: string;
  queryMode: QueryMode;
  status: CreditQueryStatus;
  providersRequested: string[];
  providersSucceeded: string[];
  providersUnconfigured: string[];
  summaryMessage: string | null;
  executedAt: string;
}

export interface AuditLogItem {
  id: number;
  userId: string | null;
  userEmail: string | null;
  subjectId: string | null;
  dniMasked: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  outcome: "SUCCESS" | "DENIED" | "RATE_LIMITED" | "ERROR";
  metadata: Record<string, unknown>;
  createdAt: string;
}
