import { SBS_CLASSIFICATION_META } from "@/lib/format";
import type {
  ConsolidatedObligation,
  CreditHealthBand,
  DataOrigin,
  ObligationStatus,
  PeriodComparison,
  PeriodEvolutionPoint,
  ProviderCode,
  ProviderObligationInput,
  ProviderSnapshotResult,
  ReportDiscrepancy,
  SbsClassification,
} from "@/types/credit";

const ENTITY_ALIASES: Array<[RegExp, string, string]> = [
  [/\bBCP\b|BANCO\s+DE\s+CREDITO\s+DEL\s+PERU/i, "BCP", "Banco de Crédito del Perú (BCP)"],
  [/\bBBVA\b|BANCO\s+CONTINENTAL/i, "BBVA", "BBVA Perú"],
  [/INTERBANK|BANCO\s+INTERNACIONAL\s+DEL\s+PERU/i, "INTERBANK", "Interbank"],
  [/SCOTIABANK/i, "SCOTIABANK", "Scotiabank Perú"],
  [/MIBANCO|MI\s+BANCO/i, "MIBANCO", "Mibanco"],
  [/PICHINCHA|FINANCIERO\s+DEL\s+PERU/i, "PICHINCHA", "Banco Pichincha"],
  [/BANBIF|INTERAMERICANO\s+DE\s+FINANZAS/i, "BANBIF", "BanBif"],
  [/FALABELLA/i, "FALABELLA", "Banco Falabella Perú"],
  [/RIPLEY/i, "RIPLEY", "Banco Ripley Perú"],
  [/CREDISCOTIA/i, "CREDISCOTIA", "CrediScotia Financiera"],
  [/FINANCIERA\s+OH|TARJETA\s+OH/i, "FINANCIERA_OH", "Financiera Oh!"],
  [/CAJA\s+AREQUIPA|CMAC\s+AREQUIPA/i, "CAJA_AREQUIPA", "Caja Arequipa"],
  [/CAJA\s+PIURA|CMAC\s+PIURA/i, "CAJA_PIURA", "Caja Piura"],
  [/CAJA\s+HUANCAYO|CMAC\s+HUANCAYO/i, "CAJA_HUANCAYO", "Caja Huancayo"],
  [/CAJA\s+CUSCO|CMAC\s+CUSCO/i, "CAJA_CUSCO", "Caja Cusco"],
  [/CAJA\s+TRUJILLO|CMAC\s+TRUJILLO/i, "CAJA_TRUJILLO", "Caja Trujillo"],
  [/COMPARTAMOS/i, "COMPARTAMOS", "Compartamos Financiera"],
  [/CONFIANZA/i, "FINANCIERA_CONFIANZA", "Financiera Confianza"],
  [/BANCO\s+DE\s+LA\s+NACION/i, "BANCO_NACION", "Banco de la Nación"],
  [/BANCOM|BANCO\s+DE\s+COMERCIO/i, "BANCOM", "Bancom"],
  [/ALFIN|AZTECA/i, "ALFIN", "Alfin Banco"],
  [/SUNAT/i, "SUNAT", "SUNAT"],
];

const ORIGIN_PRIORITY: Record<DataOrigin, number> = {
  OFFICIAL: 3,
  PRIVATE: 2,
  HISTORICAL: 1,
};

const PROVIDER_PRIORITY: Record<ProviderCode, number> = {
  SBS_OFFICIAL: 100,
  TITULAR_SBS_PDF: 95,
  EQUIFAX_INFOCORP: 80,
  SENTINEL_EXPERIAN: 78,
  XCHANGE_CCL: 70,
  TITULAR_JSON_REPORT: 65,
  RENIEC_IDENTITY: 10,
};

export function canonicalizeEntity(rawName: string): {
  code: string;
  displayName: string;
} {
  const clean = rawName
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  for (const [pattern, code, displayName] of ENTITY_ALIASES) {
    if (pattern.test(clean)) {
      return { code, displayName };
    }
  }

  const normalizedCode = clean
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 40);

  return {
    code: normalizedCode || "ENTIDAD_DESCONOCIDA",
    displayName: rawName.trim(),
  };
}

export function normalizeCreditTypeKey(creditType: string): string {
  const clean = creditType
    .trim()
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (clean.includes("TARJETA") || clean.includes("REVOLV") || clean === "TC") {
    return "TARJETA_CREDITO";
  }
  if (clean.includes("HIPOTEC")) return "HIPOTECARIO";
  if (clean.includes("VEHICUL") || clean.includes("AUTO")) return "VEHICULAR";
  if (clean.includes("MICRO")) return "MICROEMPRESA";
  if (clean.includes("PEQUENA") || clean.includes("PYME")) return "PEQUENA_EMPRESA";
  if (clean.includes("CONSUMO") || clean.includes("PERSONAL") || clean.includes("PRESTAMO")) {
    return "CONSUMO";
  }
  if (clean.includes("PROTESTO") || clean.includes("LETRA") || clean.includes("PAGARE")) {
    return "PROTESTO_COMERCIAL";
  }
  return clean.replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "") || "CREDITO";
}

function buildDedupKey(
  entityCanonicalCode: string,
  obligation: ProviderObligationInput
): string {
  const typeKey = normalizeCreditTypeKey(obligation.creditType);
  const statusGroup = obligation.status === "CANCELADO" ? "CLOSED" : "OPEN";
  if (obligation.accountReference?.trim()) {
    const cleanRef = obligation.accountReference
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "");
    return `${entityCanonicalCode}|${typeKey}|${obligation.currency}|REF:${cleanRef}`;
  }
  return `${entityCanonicalCode}|${typeKey}|${obligation.currency}|${statusGroup}`;
}

function getSourceWeight(origin: DataOrigin, providerCode: ProviderCode): number {
  return ORIGIN_PRIORITY[origin] * 1000 + (PROVIDER_PRIORITY[providerCode] ?? 0);
}

function pickWorstSbs(
  a: SbsClassification,
  b: SbsClassification
): SbsClassification {
  return SBS_CLASSIFICATION_META[a].severityOrder >=
    SBS_CLASSIFICATION_META[b].severityOrder
    ? a
    : b;
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function computeHealthScore(params: {
  obligationsCount: number;
  totalDebt: number;
  overdueDebt: number;
  refinancedDebt: number;
  maxDaysOverdue: number;
  worstSbsClassification: SbsClassification;
  discrepanciesCount: number;
}): { score: number; band: CreditHealthBand } {
  if (params.obligationsCount === 0) {
    return { score: 0, band: "SIN_DATOS" };
  }

  let score = 100;

  // Penalización por clasificación oficial SBS (Res. 11356-2008)
  const sbsPenalty: Record<SbsClassification, number> = {
    NORMAL: 0,
    CPP: 20,
    DEFICIENTE: 40,
    DUDOSO: 62,
    PERDIDA: 82,
    SIN_CALIFICACION: 5,
  };
  score -= sbsPenalty[params.worstSbsClassification];

  // Penalización por proporción de deuda vencida
  if (params.totalDebt > 0 && params.overdueDebt > 0) {
    const overdueRatio = params.overdueDebt / params.totalDebt;
    score -= Math.min(25, Math.round(overdueRatio * 30));
  }

  // Penalización por deuda refinanciada
  if (params.refinancedDebt > 0) {
    score -= 10;
  }

  // Penalización adicional por atraso prolongado
  if (params.maxDaysOverdue > 90) {
    score -= 12;
  } else if (params.maxDaysOverdue > 30) {
    score -= 6;
  }

  // Penalización leve por discrepancias entre centrales sin resolver
  if (params.discrepanciesCount > 0) {
    score -= Math.min(6, params.discrepanciesCount * 2);
  }

  const bounded = Math.max(0, Math.min(100, Math.round(score)));
  let band: CreditHealthBand = "EXCELENTE";
  if (bounded < 30) band = "CRITICA";
  else if (bounded < 50) band = "RIESGO_ALTO";
  else if (bounded < 70) band = "MODERADA";
  else if (bounded < 88) band = "BUENA";

  return { score: bounded, band };
}

export interface ConsolidationOutput {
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
  lastSourceUpdate: string | null;
  obligations: ConsolidatedObligation[];
  discrepancies: ReportDiscrepancy[];
}

interface CandidateObligation {
  providerCode: ProviderCode;
  dataOrigin: DataOrigin;
  sourceUpdatedAt: string | null;
  entityCanonicalCode: string;
  entityDisplayName: string;
  dedupKey: string;
  obligation: ProviderObligationInput;
}

/**
 * Motor de Consolidación Crediticia:
 * - Unifica información multi-fuente (SBS oficial, Equifax/Infocorp, Sentinel/Experian, Xchange/CCL)
 * - Detecta y fusiona obligaciones duplicadas sin doble conteo de deuda
 * - Identifica discrepancias de saldo, estado y calificación entre centrales
 * - Preserva procedencia, fechas de actualización y escalas nativas de cada proveedor
 */
export function consolidateProviderSnapshots(
  snapshots: ProviderSnapshotResult[]
): ConsolidationOutput {
  const successfulSnapshots = snapshots.filter(
    (s) => s.status === "SUCCESS" || s.obligations.length > 0
  );

  const grouped = new Map<string, CandidateObligation[]>();
  let totalRawObligations = 0;

  // Líneas de crédito disponibles: prioriza fuente oficial para evitar duplicar líneas
  let availableCreditLines = 0;
  let availableLinesWeight = -1;
  let lastSourceUpdate: string | null = null;

  for (const snap of successfulSnapshots) {
    if (snap.sourceUpdatedAt) {
      if (
        !lastSourceUpdate ||
        new Date(snap.sourceUpdatedAt).getTime() >
          new Date(lastSourceUpdate).getTime()
      ) {
        lastSourceUpdate = snap.sourceUpdatedAt;
      }
    }

    const snapWeight = getSourceWeight(snap.dataOrigin, snap.providerCode);
    if (snap.availableCreditLines > 0 && snapWeight >= availableLinesWeight) {
      availableCreditLines = snap.availableCreditLines;
      availableLinesWeight = snapWeight;
    }

    for (const ob of snap.obligations) {
      totalRawObligations += 1;
      const entity = canonicalizeEntity(ob.entityName);
      const dedupKey = buildDedupKey(entity.code, ob);
      const bucket = grouped.get(dedupKey) ?? [];
      bucket.push({
        providerCode: snap.providerCode,
        dataOrigin: snap.dataOrigin,
        sourceUpdatedAt: snap.sourceUpdatedAt,
        entityCanonicalCode: entity.code,
        entityDisplayName: entity.displayName,
        dedupKey,
        obligation: ob,
      });
      grouped.set(dedupKey, bucket);
    }
  }

  const consolidatedObligations: ConsolidatedObligation[] = [];
  const discrepancies: ReportDiscrepancy[] = [];

  for (const [dedupKey, candidates] of grouped.entries()) {
    // Ordena por peso de procedencia (Oficial SBS > Privada CEPIR > Histórica) y luego por fecha más reciente
    const sorted = [...candidates].sort((a, b) => {
      const weightDiff =
        getSourceWeight(b.dataOrigin, b.providerCode) -
        getSourceWeight(a.dataOrigin, a.providerCode);
      if (weightDiff !== 0) return weightDiff;
      const timeA = a.sourceUpdatedAt ? new Date(a.sourceUpdatedAt).getTime() : 0;
      const timeB = b.sourceUpdatedAt ? new Date(b.sourceUpdatedAt).getTime() : 0;
      return timeB - timeA;
    });

    const primary = sorted[0];
    const contributingProviders = Array.from(
      new Set(sorted.map((c) => c.providerCode))
    );

    let mergedOriginalAmount = primary.obligation.originalAmount;
    let mergedMonthlyInstallment = primary.obligation.monthlyInstallment;
    let mergedContractedAt = primary.obligation.contractedAt;
    let mergedDueAt = primary.obligation.dueAt;
    let mergedDaysOverdue = primary.obligation.daysOverdue;
    let mergedSbs = primary.obligation.sbsClassification;

    // Combina historial de pagos de todas las fuentes sin duplicar (period + provider)
    const historyMap = new Map<
      string,
      ConsolidatedObligation["paymentHistory"][number]
    >();
    for (const cand of sorted) {
      for (const h of cand.obligation.paymentHistory ?? []) {
        const key = `${h.period}|${cand.providerCode}`;
        if (!historyMap.has(key)) {
          historyMap.set(key, {
            ...h,
            sourceProviderCode: cand.providerCode,
          });
        }
      }
    }

    // Completa campos faltantes desde fuentes secundarias y detecta discrepancias
    for (let i = 1; i < sorted.length; i += 1) {
      const secondary = sorted[i];

      if (mergedOriginalAmount === null && secondary.obligation.originalAmount !== null) {
        mergedOriginalAmount = secondary.obligation.originalAmount;
      }
      if (
        mergedMonthlyInstallment === null &&
        secondary.obligation.monthlyInstallment !== null
      ) {
        mergedMonthlyInstallment = secondary.obligation.monthlyInstallment;
      }
      if (!mergedContractedAt && secondary.obligation.contractedAt) {
        mergedContractedAt = secondary.obligation.contractedAt;
      }
      if (!mergedDueAt && secondary.obligation.dueAt) {
        mergedDueAt = secondary.obligation.dueAt;
      }

      // En días de atraso y calificación, conservar la evidencia más prudente/severa y auditar discrepancia
      mergedDaysOverdue = Math.max(mergedDaysOverdue, secondary.obligation.daysOverdue);

      // 1. Discrepancia de saldo pendiente (> S/ 1.00 y > 1% relativo)
      const diffBalance = Math.abs(
        primary.obligation.currentBalance - secondary.obligation.currentBalance
      );
      const baseBalance = Math.max(
        primary.obligation.currentBalance,
        secondary.obligation.currentBalance,
        1
      );
      if (diffBalance > 1 && diffBalance / baseBalance > 0.01) {
        discrepancies.push({
          dedupKey,
          entityName: primary.entityDisplayName,
          fieldName: "current_balance",
          severity: diffBalance > 500 || diffBalance / baseBalance > 0.15 ? "HIGH" : "MEDIUM",
          providerACode: primary.providerCode,
          providerAValue: `${primary.obligation.currency} ${primary.obligation.currentBalance.toFixed(2)}`,
          providerBCode: secondary.providerCode,
          providerBValue: `${secondary.obligation.currency} ${secondary.obligation.currentBalance.toFixed(2)}`,
          resolutionNote: `Se priorizó el saldo de ${primary.providerCode} (${primary.dataOrigin}) para evitar doble conteo.`,
        });
      }

      // 2. Discrepancia de calificación SBS
      if (
        primary.obligation.sbsClassification !== "SIN_CALIFICACION" &&
        secondary.obligation.sbsClassification !== "SIN_CALIFICACION" &&
        primary.obligation.sbsClassification !== secondary.obligation.sbsClassification
      ) {
        discrepancies.push({
          dedupKey,
          entityName: primary.entityDisplayName,
          fieldName: "sbs_classification",
          severity: "HIGH",
          providerACode: primary.providerCode,
          providerAValue: primary.obligation.sbsClassification,
          providerBCode: secondary.providerCode,
          providerBValue: secondary.obligation.sbsClassification,
          resolutionNote: `Divergencia de calificación entre centrales; se reporta la calificación prudencial y se preserva la procedencia.`,
        });
      }
      mergedSbs = pickWorstSbs(mergedSbs, secondary.obligation.sbsClassification);

      // 3. Discrepancia de estado de la obligación
      if (primary.obligation.status !== secondary.obligation.status) {
        discrepancies.push({
          dedupKey,
          entityName: primary.entityDisplayName,
          fieldName: "status",
          severity: "HIGH",
          providerACode: primary.providerCode,
          providerAValue: primary.obligation.status,
          providerBCode: secondary.providerCode,
          providerBValue: secondary.obligation.status,
          resolutionNote: `Se mantuvo el estado reportado por ${primary.providerCode}. Verificar actualización de cancelación/regularización.`,
        });
      }
    }

    const finalStatus: ObligationStatus = primary.obligation.status;
    consolidatedObligations.push({
      dedupKey,
      entityCanonicalCode: primary.entityCanonicalCode,
      entityName: primary.entityDisplayName,
      creditType: primary.obligation.creditType,
      currency: primary.obligation.currency,
      originalAmount:
        mergedOriginalAmount !== null ? roundMoney(mergedOriginalAmount) : null,
      currentBalance: roundMoney(primary.obligation.currentBalance),
      overdueAmount: roundMoney(primary.obligation.overdueAmount),
      monthlyInstallment:
        mergedMonthlyInstallment !== null
          ? roundMoney(mergedMonthlyInstallment)
          : null,
      status: finalStatus,
      contractedAt: mergedContractedAt,
      dueAt: mergedDueAt,
      daysOverdue: mergedDaysOverdue,
      sbsClassification: mergedSbs,
      providerRatingRaw: primary.obligation.providerRatingRaw,
      providerScaleRaw: primary.obligation.providerScaleRaw,
      primaryProviderCode: primary.providerCode,
      contributingProviders,
      dataOrigin: primary.dataOrigin,
      sourceUpdatedAt: primary.sourceUpdatedAt,
      paymentHistory: Array.from(historyMap.values()).sort((a, b) =>
        a.period.localeCompare(b.period)
      ),
    });
  }

  let totalDebt = 0;
  let overdueDebt = 0;
  let refinancedDebt = 0;
  let activeCreditsCount = 0;
  let closedCreditsCount = 0;
  let maxDaysOverdue = 0;
  let worstSbsClassification: SbsClassification = "SIN_CALIFICACION";
  const distinctEntities = new Set<string>();

  for (const ob of consolidatedObligations) {
    distinctEntities.add(ob.entityCanonicalCode);

    if (ob.status === "CANCELADO") {
      closedCreditsCount += 1;
    } else {
      activeCreditsCount += 1;
      totalDebt += ob.currentBalance;
      if (ob.overdueAmount > 0) {
        overdueDebt += ob.overdueAmount;
      } else if (
        ob.status === "VENCIDO" ||
        ob.status === "JUDICIAL" ||
        ob.status === "CASTIGADO"
      ) {
        overdueDebt += ob.currentBalance;
      }
      if (ob.status === "REFINANCIADO") {
        refinancedDebt += ob.currentBalance;
      }
    }

    if (ob.daysOverdue > maxDaysOverdue) {
      maxDaysOverdue = ob.daysOverdue;
    }
    worstSbsClassification = pickWorstSbs(
      worstSbsClassification,
      ob.sbsClassification
    );
  }

  totalDebt = roundMoney(totalDebt);
  overdueDebt = roundMoney(overdueDebt);
  refinancedDebt = roundMoney(refinancedDebt);
  availableCreditLines = roundMoney(availableCreditLines);

  const health = computeHealthScore({
    obligationsCount: consolidatedObligations.length,
    totalDebt,
    overdueDebt,
    refinancedDebt,
    maxDaysOverdue,
    worstSbsClassification,
    discrepanciesCount: discrepancies.length,
  });

  return {
    currency: "PEN",
    totalDebt,
    overdueDebt,
    refinancedDebt,
    availableCreditLines,
    entitiesCount: distinctEntities.size,
    activeCreditsCount,
    closedCreditsCount,
    maxDaysOverdue,
    worstSbsClassification,
    healthScore: health.score,
    healthBand: health.band,
    deduplicatedCount: Math.max(0, totalRawObligations - consolidatedObligations.length),
    lastSourceUpdate,
    obligations: consolidatedObligations.sort(
      (a, b) => b.currentBalance - a.currentBalance
    ),
    discrepancies,
  };
}

export function computePeriodComparison(
  evolution: PeriodEvolutionPoint[]
): PeriodComparison | null {
  if (evolution.length < 2) return null;
  const previous = evolution[evolution.length - 2];
  const current = evolution[evolution.length - 1];

  const totalDebtDelta = roundMoney(current.totalDebt - previous.totalDebt);
  const totalDebtDeltaPct =
    previous.totalDebt > 0
      ? roundMoney((totalDebtDelta / previous.totalDebt) * 100)
      : null;

  return {
    currentPeriod: current.reportPeriod,
    previousPeriod: previous.reportPeriod,
    totalDebtDelta,
    totalDebtDeltaPct,
    overdueDebtDelta: roundMoney(current.overdueDebt - previous.overdueDebt),
    activeCreditsDelta:
      current.activeCreditsCount - previous.activeCreditsCount,
    healthScoreDelta: current.healthScore - previous.healthScore,
  };
}
