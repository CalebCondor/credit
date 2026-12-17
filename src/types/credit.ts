export type DocumentSourceType =
  | "SBS"
  | "EQUIFAX_INFOCORP"
  | "SENTINEL"
  | "BANK_STATEMENT"
  | "LOAN_CARD_REPORT"
  | "OTHER_FINANCIAL";

export type ExtractionMethod =
  | "PDF_TEXT"
  | "IMAGE_OCR"
  | "COPIED_TEXT"
  | "MANUAL_FORM";

export type DniMatchStatus =
  | "MATCHED"
  | "NOT_FOUND_IN_DOC"
  | "DECLARED_MANUAL";

export type SbsClassification =
  | "NORMAL"
  | "CPP"
  | "DEFICIENTE"
  | "DUDOSO"
  | "PERDIDA"
  | "SIN_CALIFICACION";

export type ObligationStatus =
  | "VIGENTE"
  | "VENCIDO"
  | "REFINANCIADO"
  | "JUDICIAL"
  | "CASTIGADO"
  | "CANCELADO"
  | "NO_DETERMINADO";

export type PaymentStatus =
  | "PUNTUAL"
  | "ATRASO_LEVE"
  | "MOROSO"
  | "REFINANCIADO"
  | "CANCELADO"
  | "SIN_REPORTE";

export interface PaymentHistoryEntry {
  period: string; // YYYY-MM
  sbsClassification: SbsClassification;
  daysOverdue: number | null;
  balance: number;
  paymentStatus: PaymentStatus;
  sourceLabel?: string;
}

export interface ExtractedObligationInput {
  entityName: string;
  creditType: string;
  currency: "PEN" | "USD";
  originalAmount: number | null;
  currentBalance: number;
  overdueAmount: number | null;
  monthlyInstallment: number | null;
  status: ObligationStatus;
  contractedAt: string | null; // YYYY-MM-DD
  dueAt: string | null; // YYYY-MM-DD
  daysOverdue: number | null;
  sbsClassification: SbsClassification;
  providerRatingRaw: string | null;
  providerScaleRaw: string | null;
  accountReference: string | null;
  sourceReference: string;
  paymentHistory: PaymentHistoryEntry[];
}

export interface ImportedDocumentRecord {
  id: string;
  subjectId: string;
  consentId: string;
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
  obligationsCount: number;
  createdAt: string;
}

export interface DocumentObligationRecord extends ExtractedObligationInput {
  id: string;
  documentId: string;
  subjectId: string;
  entityCanonicalCode: string;
  createdAt: string;
}

export interface ImportedDocumentWithObligations
  extends ImportedDocumentRecord {
  obligations: DocumentObligationRecord[];
}

export interface ObligationProvenanceRef {
  documentId: string;
  fileName: string;
  sourceType: DocumentSourceType;
  sourceLabel: string;
  reportPeriod: string;
  documentIssuedAt: string | null;
  sourceReference: string;
  reportedBalance: number;
  reportedStatus: ObligationStatus;
  reportedRating: string | null;
}

export interface ConsolidatedObligation {
  dedupKey: string;
  entityCanonicalCode: string;
  entityName: string;
  creditType: string;
  currency: "PEN" | "USD";
  originalAmount: number | null;
  currentBalance: number;
  overdueAmount: number | null;
  monthlyInstallment: number | null;
  status: ObligationStatus;
  contractedAt: string | null;
  dueAt: string | null;
  daysOverdue: number | null;
  sbsClassification: SbsClassification;
  providerRatingRaw: string | null;
  providerScaleRaw: string | null;
  primarySourceType: DocumentSourceType;
  primarySourceLabel: string;
  primaryDocumentDate: string | null;
  primaryReference: string;
  provenance: ObligationProvenanceRef[];
  paymentHistory: PaymentHistoryEntry[];
}

export interface ProviderRatingCard {
  documentId: string;
  sourceType: DocumentSourceType;
  sourceLabel: string;
  fileName: string;
  reportPeriod: string;
  documentIssuedAt: string | null;
  sourceUpdatedAt: string | null;
  providerScaleLabel: string | null;
  providerScoreRaw: string | null;
  providerRatingRaw: string | null;
  worstSbsInDocument: SbsClassification;
  obligationsCount: number;
}

export interface ReportDiscrepancy {
  dedupKey: string;
  entityName: string;
  fieldName: "current_balance" | "sbs_classification" | "status";
  severity: "MEDIUM" | "HIGH";
  sourceALabel: string;
  sourceADate: string | null;
  sourceAValue: string;
  sourceBLabel: string;
  sourceBDate: string | null;
  sourceBValue: string;
  resolutionNote: string;
}

export interface PeriodEvolutionPoint {
  reportPeriod: string;
  totalDebt: number;
  overdueDebt: number;
  activeCreditsCount: number;
  closedCreditsCount: number;
  undeterminedCreditsCount: number;
  documentsCount: number;
}

export interface PeriodComparison {
  currentPeriod: string;
  previousPeriod: string;
  totalDebtDelta: number;
  totalDebtDeltaPct: number | null;
  overdueDebtDelta: number;
  activeCreditsDelta: number;
}

export interface PersonalDashboardBundle {
  subjectId: string;
  dniMasked: string;
  holderFullName: string | null;
  documentsCount: number;
  latestReportPeriod: string | null;
  currency: "PEN";
  totalDebt: number;
  overdueDebt: number;
  refinancedDebt: number;
  availableCreditLines: number | null;
  entitiesCount: number;
  activeCreditsCount: number;
  closedCreditsCount: number;
  undeterminedCreditsCount: number;
  maxDaysOverdue: number | null;
  worstSbsClassification: SbsClassification;
  deduplicatedCount: number;
  obligations: ConsolidatedObligation[];
  providerRatings: ProviderRatingCard[];
  discrepancies: ReportDiscrepancy[];
  evolution: PeriodEvolutionPoint[];
  comparison: PeriodComparison | null;
  documents: ImportedDocumentRecord[];
  alerts: Array<{
    severity: "INFO" | "WARNING" | "CRITICAL";
    title: string;
    description: string;
  }>;
}

export interface AuditLogItem {
  id: number;
  subjectId: string | null;
  dniMasked: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  outcome: "SUCCESS" | "DENIED" | "RATE_LIMITED" | "ERROR";
  metadata: Record<string, unknown>;
  createdAt: string;
}
