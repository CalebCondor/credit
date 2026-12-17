import { DOCUMENT_SOURCE_META, SBS_CLASSIFICATION_META } from "@/lib/format";
import type {
  ConsolidatedObligation,
  DocumentObligationRecord,
  DocumentSourceType,
  ImportedDocumentWithObligations,
  ObligationProvenanceRef,
  ObligationStatus,
  PeriodComparison,
  PeriodEvolutionPoint,
  PersonalDashboardBundle,
  ProviderRatingCard,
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
    code: normalizedCode || "ENTIDAD_NO_IDENTIFICADA",
    displayName: rawName.trim(),
  };
}

export function findKnownEntityInText(
  text: string
): { code: string; displayName: string } | null {
  const clean = text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  for (const [pattern, code, displayName] of ENTITY_ALIASES) {
    if (pattern.test(clean)) {
      return { code, displayName };
    }
  }
  return null;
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
  if (
    clean.includes("CONSUMO") ||
    clean.includes("PERSONAL") ||
    clean.includes("PRESTAMO")
  ) {
    return "CONSUMO";
  }
  if (
    clean.includes("SISTEMA FINANCIERO") ||
    clean.includes("OBLIGACION REPORTADA") ||
    clean.includes("OBLIGACION FINANCIERA") ||
    clean.includes("OBLIGACION BANCARIA")
  ) {
    return "CREDITO_GENERAL";
  }
  return clean.replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "") || "CREDITO_GENERAL";
}

function buildDedupKey(ob: DocumentObligationRecord): string {
  const typeKey = normalizeCreditTypeKey(ob.creditType);
  if (ob.accountReference?.trim()) {
    const cleanRef = ob.accountReference
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "");
    return `${ob.entityCanonicalCode}|${typeKey}|${ob.currency}|REF:${cleanRef}`;
  }
  const closedMarker = ob.status === "CANCELADO" ? "CLOSED" : "ACTIVE_OR_UNKNOWN";
  return `${ob.entityCanonicalCode}|${typeKey}|${ob.currency}|${closedMarker}`;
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

interface CandidateRecord {
  doc: ImportedDocumentWithObligations;
  ob: DocumentObligationRecord;
  dedupKey: string;
}

function consolidateDocumentSubset(docs: ImportedDocumentWithObligations[]): {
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
  discrepancies: ReportDiscrepancy[];
} {
  const grouped = new Map<string, CandidateRecord[]>();
  let totalRaw = 0;
  let availableCreditLines: number | null = null;
  let availableLinesPriority = -1;

  for (const doc of docs) {
    const priority = DOCUMENT_SOURCE_META[doc.sourceType].priority;
    if (
      doc.availableCreditLines !== null &&
      priority >= availableLinesPriority
    ) {
      availableCreditLines = doc.availableCreditLines;
      availableLinesPriority = priority;
    }

    for (const ob of doc.obligations) {
      totalRaw += 1;
      const dedupKey = buildDedupKey(ob);
      const list = grouped.get(dedupKey) ?? [];
      list.push({ doc, ob, dedupKey });
      grouped.set(dedupKey, list);
    }
  }

  const obligations: ConsolidatedObligation[] = [];
  const discrepancies: ReportDiscrepancy[] = [];

  for (const [dedupKey, candidates] of grouped.entries()) {
    const sorted = [...candidates].sort((a, b) => {
      const pDiff =
        DOCUMENT_SOURCE_META[b.doc.sourceType].priority -
        DOCUMENT_SOURCE_META[a.doc.sourceType].priority;
      if (pDiff !== 0) return pDiff;
      const dateA = new Date(a.doc.documentIssuedAt ?? a.doc.createdAt).getTime();
      const dateB = new Date(b.doc.documentIssuedAt ?? b.doc.createdAt).getTime();
      return dateB - dateA;
    });

    const primary = sorted[0];
    let mergedOriginalAmount = primary.ob.originalAmount;
    let mergedOverdueAmount = primary.ob.overdueAmount;
    let mergedMonthlyInstallment = primary.ob.monthlyInstallment;
    let mergedContractedAt = primary.ob.contractedAt;
    let mergedDueAt = primary.ob.dueAt;
    let mergedDaysOverdue = primary.ob.daysOverdue;
    let mergedStatus: ObligationStatus = primary.ob.status;
    let mergedSbs: SbsClassification = primary.ob.sbsClassification;

    const provenance: ObligationProvenanceRef[] = sorted.map((c) => ({
      documentId: c.doc.id,
      fileName: c.doc.fileName,
      sourceType: c.doc.sourceType,
      sourceLabel: c.doc.sourceLabel,
      reportPeriod: c.doc.reportPeriod,
      documentIssuedAt: c.doc.documentIssuedAt,
      sourceReference: c.ob.sourceReference,
      reportedBalance: c.ob.currentBalance,
      reportedStatus: c.ob.status,
      reportedRating:
        c.ob.providerRatingRaw ??
        (c.ob.sbsClassification !== "SIN_CALIFICACION"
          ? c.ob.sbsClassification
          : null),
    }));

    const historyMap = new Map<
      string,
      ConsolidatedObligation["paymentHistory"][number]
    >();
    for (const cand of sorted) {
      for (const h of cand.ob.paymentHistory) {
        const key = `${h.period}|${cand.doc.sourceType}`;
        if (!historyMap.has(key)) {
          historyMap.set(key, {
            ...h,
            sourceLabel: cand.doc.sourceLabel,
          });
        }
      }
    }

    for (let i = 1; i < sorted.length; i += 1) {
      const secondary = sorted[i];

      if (mergedOriginalAmount === null && secondary.ob.originalAmount !== null) {
        mergedOriginalAmount = secondary.ob.originalAmount;
      }
      if (mergedOverdueAmount === null && secondary.ob.overdueAmount !== null) {
        mergedOverdueAmount = secondary.ob.overdueAmount;
      }
      if (
        mergedMonthlyInstallment === null &&
        secondary.ob.monthlyInstallment !== null
      ) {
        mergedMonthlyInstallment = secondary.ob.monthlyInstallment;
      }
      if (!mergedContractedAt && secondary.ob.contractedAt) {
        mergedContractedAt = secondary.ob.contractedAt;
      }
      if (!mergedDueAt && secondary.ob.dueAt) {
        mergedDueAt = secondary.ob.dueAt;
      }
      if (secondary.ob.daysOverdue !== null) {
        mergedDaysOverdue =
          mergedDaysOverdue === null
            ? secondary.ob.daysOverdue
            : Math.max(mergedDaysOverdue, secondary.ob.daysOverdue);
      }

      // Nunca asumir estado: solo adoptar estado de fuente secundaria si la primaria no lo determinó
      if (
        mergedStatus === "NO_DETERMINADO" &&
        secondary.ob.status !== "NO_DETERMINADO"
      ) {
        mergedStatus = secondary.ob.status;
      } else if (
        primary.ob.status !== "NO_DETERMINADO" &&
        secondary.ob.status !== "NO_DETERMINADO" &&
        primary.ob.status !== secondary.ob.status
      ) {
        discrepancies.push({
          dedupKey,
          entityName: primary.ob.entityName,
          fieldName: "status",
          severity: "HIGH",
          sourceALabel: `${primary.doc.sourceLabel} (${primary.doc.fileName})`,
          sourceADate: primary.doc.documentIssuedAt,
          sourceAValue: primary.ob.status,
          sourceBLabel: `${secondary.doc.sourceLabel} (${secondary.doc.fileName})`,
          sourceBDate: secondary.doc.documentIssuedAt,
          sourceBValue: secondary.ob.status,
          resolutionNote: `Diferencia de estado entre reportes; se mantuvo ${primary.ob.status} según ${primary.doc.sourceLabel}.`,
        });
      }

      // Diferencia de saldo (> S/ 1.00 y > 1%)
      const diff = Math.abs(
        primary.ob.currentBalance - secondary.ob.currentBalance
      );
      const base = Math.max(
        primary.ob.currentBalance,
        secondary.ob.currentBalance,
        1
      );
      if (diff > 1 && diff / base > 0.01) {
        discrepancies.push({
          dedupKey,
          entityName: primary.ob.entityName,
          fieldName: "current_balance",
          severity: diff > 500 || diff / base > 0.15 ? "HIGH" : "MEDIUM",
          sourceALabel: `${primary.doc.sourceLabel} (${primary.doc.fileName})`,
          sourceADate: primary.doc.documentIssuedAt,
          sourceAValue: `${primary.ob.currency} ${primary.ob.currentBalance.toFixed(2)}`,
          sourceBLabel: `${secondary.doc.sourceLabel} (${secondary.doc.fileName})`,
          sourceBDate: secondary.doc.documentIssuedAt,
          sourceBValue: `${secondary.ob.currency} ${secondary.ob.currentBalance.toFixed(2)}`,
          resolutionNote: `Se tomó el saldo de ${primary.doc.sourceLabel} para evitar doble conteo.`,
        });
      }

      // Diferencia de calificación crediticia
      if (
        primary.ob.sbsClassification !== "SIN_CALIFICACION" &&
        secondary.ob.sbsClassification !== "SIN_CALIFICACION" &&
        primary.ob.sbsClassification !== secondary.ob.sbsClassification
      ) {
        discrepancies.push({
          dedupKey,
          entityName: primary.ob.entityName,
          fieldName: "sbs_classification",
          severity: "HIGH",
          sourceALabel: `${primary.doc.sourceLabel} (${primary.doc.fileName})`,
          sourceADate: primary.doc.documentIssuedAt,
          sourceAValue: primary.ob.sbsClassification,
          sourceBLabel: `${secondary.doc.sourceLabel} (${secondary.doc.fileName})`,
          sourceBDate: secondary.doc.documentIssuedAt,
          sourceBValue: secondary.ob.sbsClassification,
          resolutionNote:
            "Se conservan ambas calificaciones en la procedencia y se destaca la más severa por prudencia.",
        });
      }
      mergedSbs = pickWorstSbs(mergedSbs, secondary.ob.sbsClassification);
    }

    obligations.push({
      dedupKey,
      entityCanonicalCode: primary.ob.entityCanonicalCode,
      entityName: primary.ob.entityName,
      creditType: primary.ob.creditType,
      currency: primary.ob.currency,
      originalAmount:
        mergedOriginalAmount !== null ? roundMoney(mergedOriginalAmount) : null,
      currentBalance: roundMoney(primary.ob.currentBalance),
      overdueAmount:
        mergedOverdueAmount !== null ? roundMoney(mergedOverdueAmount) : null,
      monthlyInstallment:
        mergedMonthlyInstallment !== null
          ? roundMoney(mergedMonthlyInstallment)
          : null,
      status: mergedStatus,
      contractedAt: mergedContractedAt,
      dueAt: mergedDueAt,
      daysOverdue: mergedDaysOverdue,
      sbsClassification: mergedSbs,
      providerRatingRaw: primary.ob.providerRatingRaw,
      providerScaleRaw: primary.ob.providerScaleRaw,
      primarySourceType: primary.doc.sourceType,
      primarySourceLabel: primary.doc.sourceLabel,
      primaryDocumentDate: primary.doc.documentIssuedAt,
      primaryReference: primary.ob.sourceReference,
      provenance,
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
  let undeterminedCreditsCount = 0;
  let maxDaysOverdue: number | null = null;
  let worstSbsClassification: SbsClassification = "SIN_CALIFICACION";
  const entities = new Set<string>();

  for (const ob of obligations) {
    entities.add(ob.entityCanonicalCode);

    if (ob.status === "CANCELADO") {
      closedCreditsCount += 1;
    } else {
      if (ob.status === "NO_DETERMINADO") {
        undeterminedCreditsCount += 1;
      } else {
        activeCreditsCount += 1;
      }

      totalDebt += ob.currentBalance;

      if (ob.overdueAmount !== null && ob.overdueAmount > 0) {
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

    if (ob.daysOverdue !== null) {
      maxDaysOverdue =
        maxDaysOverdue === null
          ? ob.daysOverdue
          : Math.max(maxDaysOverdue, ob.daysOverdue);
    }

    worstSbsClassification = pickWorstSbs(
      worstSbsClassification,
      ob.sbsClassification
    );
  }

  return {
    totalDebt: roundMoney(totalDebt),
    overdueDebt: roundMoney(overdueDebt),
    refinancedDebt: roundMoney(refinancedDebt),
    availableCreditLines:
      availableCreditLines !== null ? roundMoney(availableCreditLines) : null,
    entitiesCount: entities.size,
    activeCreditsCount,
    closedCreditsCount,
    undeterminedCreditsCount,
    maxDaysOverdue,
    worstSbsClassification,
    deduplicatedCount: Math.max(0, totalRaw - obligations.length),
    obligations: obligations.sort((a, b) => b.currentBalance - a.currentBalance),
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
  };
}

/**
 * Motor de Consolidación Personal Multi-Documento:
 * Centraliza todos los documentos importados por el titular para un DNI.
 * - Selecciona la foto más reciente por cada fuente para el resumen actual
 * - Deduplica obligaciones repetidas entre reportes distintos
 * - Construye evolución histórica por periodo
 * - Conserva procedencia, fecha y referencia original de cada registro
 */
export function consolidatePersonalDocuments(params: {
  subjectId: string;
  dniMasked: string;
  holderFullName: string | null;
  documents: ImportedDocumentWithObligations[];
}): PersonalDashboardBundle {
  const { subjectId, dniMasked, holderFullName, documents } = params;

  // 1. Evolución histórica agrupada por periodo (YYYY-MM)
  const byPeriod = new Map<string, ImportedDocumentWithObligations[]>();
  for (const doc of documents) {
    const list = byPeriod.get(doc.reportPeriod) ?? [];
    list.push(doc);
    byPeriod.set(doc.reportPeriod, list);
  }

  const sortedPeriods = Array.from(byPeriod.keys()).sort((a, b) =>
    a.localeCompare(b)
  );
  const evolution: PeriodEvolutionPoint[] = sortedPeriods.map((period) => {
    const periodDocs = byPeriod.get(period) ?? [];
    const summary = consolidateDocumentSubset(periodDocs);
    return {
      reportPeriod: period,
      totalDebt: summary.totalDebt,
      overdueDebt: summary.overdueDebt,
      activeCreditsCount: summary.activeCreditsCount,
      closedCreditsCount: summary.closedCreditsCount,
      undeterminedCreditsCount: summary.undeterminedCreditsCount,
      documentsCount: periodDocs.length,
    };
  });

  // 2. Para la vista actual consolidada: toma los documentos más recientes por tipo de fuente
  // (y permite múltiples estados de cuenta bancarios del periodo más reciente)
  const latestPeriod =
    sortedPeriods.length > 0 ? sortedPeriods[sortedPeriods.length - 1] : null;

  const latestByBureau = new Map<
    DocumentSourceType,
    ImportedDocumentWithObligations
  >();
  const latestStatements: ImportedDocumentWithObligations[] = [];

  const docsNewestFirst = [...documents].sort((a, b) => {
    const periodDiff = b.reportPeriod.localeCompare(a.reportPeriod);
    if (periodDiff !== 0) return periodDiff;
    return (
      new Date(b.documentIssuedAt ?? b.createdAt).getTime() -
      new Date(a.documentIssuedAt ?? a.createdAt).getTime()
    );
  });

  for (const doc of docsNewestFirst) {
    if (
      doc.sourceType === "SBS" ||
      doc.sourceType === "EQUIFAX_INFOCORP" ||
      doc.sourceType === "SENTINEL"
    ) {
      if (!latestByBureau.has(doc.sourceType)) {
        latestByBureau.set(doc.sourceType, doc);
      }
    } else if (!latestPeriod || doc.reportPeriod === latestPeriod) {
      latestStatements.push(doc);
    }
  }

  const activeDocsForCurrentView = [
    ...Array.from(latestByBureau.values()),
    ...latestStatements,
  ];
  const currentDocs =
    activeDocsForCurrentView.length > 0
      ? activeDocsForCurrentView
      : docsNewestFirst;

  const consolidated = consolidateDocumentSubset(currentDocs);

  // 3. Calificación crediticia por proveedor (conservando la escala de cada reporte)
  const providerRatings: ProviderRatingCard[] = currentDocs.map((doc) => {
    let worstInDoc: SbsClassification = "SIN_CALIFICACION";
    for (const ob of doc.obligations) {
      worstInDoc = pickWorstSbs(worstInDoc, ob.sbsClassification);
    }
    return {
      documentId: doc.id,
      sourceType: doc.sourceType,
      sourceLabel: doc.sourceLabel,
      fileName: doc.fileName,
      reportPeriod: doc.reportPeriod,
      documentIssuedAt: doc.documentIssuedAt,
      sourceUpdatedAt: doc.sourceUpdatedAt,
      providerScaleLabel: doc.providerScaleLabel,
      providerScoreRaw: doc.providerScoreRaw,
      providerRatingRaw: doc.providerRatingRaw,
      worstSbsInDocument: worstInDoc,
      obligationsCount: doc.obligations.length,
    };
  });

  // 4. Alertas estrictamente basadas en hechos documentados (sin estimaciones)
  const alerts: PersonalDashboardBundle["alerts"] = [];
  if (
    consolidated.worstSbsClassification === "PERDIDA" ||
    consolidated.worstSbsClassification === "DUDOSO"
  ) {
    alerts.push({
      severity: "CRITICAL",
      title: `Calificación ${consolidated.worstSbsClassification} reportada en tus documentos`,
      description:
        "Según la Resolución SBS N.° 11356-2008, estas categorías reflejan atrasos mayores a 60 días y pueden afectar tu evaluación en otras entidades.",
    });
  } else if (
    consolidated.worstSbsClassification === "DEFICIENTE" ||
    consolidated.worstSbsClassification === "CPP"
  ) {
    alerts.push({
      severity: "WARNING",
      title: `Calificación preventiva (${consolidated.worstSbsClassification}) registrada`,
      description:
        "Al menos un reporte refleja retrasos de pago. Verifica las fechas de vencimiento en el detalle de obligaciones.",
    });
  }

  if (consolidated.overdueDebt > 0) {
    alerts.push({
      severity: "CRITICAL",
      title: `Deuda vencida reportada: S/ ${consolidated.overdueDebt.toFixed(2)}`,
      description:
        "Monto explícitamente reportado como vencido o en mora en tus documentos importados.",
    });
  }

  if (consolidated.discrepancies.length > 0) {
    alerts.push({
      severity: "WARNING",
      title: `${consolidated.discrepancies.length} diferencia(s) detectada(s) entre tus reportes`,
      description:
        "Se encontraron diferencias de saldo, estado o calificación entre documentos de distintas fuentes. Revisa la sección de diferencias para verificar fechas de corte.",
    });
  }

  if (consolidated.undeterminedCreditsCount > 0) {
    alerts.push({
      severity: "INFO",
      title: `${consolidated.undeterminedCreditsCount} obligación(es) con estado no determinado en el documento`,
      description:
        "El sistema no asume que una obligación esté vigente o cancelada si el documento importado no lo indica explícitamente.",
    });
  }

  return {
    subjectId,
    dniMasked,
    holderFullName,
    documentsCount: documents.length,
    latestReportPeriod: latestPeriod,
    currency: "PEN",
    totalDebt: consolidated.totalDebt,
    overdueDebt: consolidated.overdueDebt,
    refinancedDebt: consolidated.refinancedDebt,
    availableCreditLines: consolidated.availableCreditLines,
    entitiesCount: consolidated.entitiesCount,
    activeCreditsCount: consolidated.activeCreditsCount,
    closedCreditsCount: consolidated.closedCreditsCount,
    undeterminedCreditsCount: consolidated.undeterminedCreditsCount,
    maxDaysOverdue: consolidated.maxDaysOverdue,
    worstSbsClassification: consolidated.worstSbsClassification,
    deduplicatedCount: consolidated.deduplicatedCount,
    obligations: consolidated.obligations,
    providerRatings,
    discrepancies: consolidated.discrepancies,
    evolution,
    comparison: computePeriodComparison(evolution),
    documents: docsNewestFirst.map((d) => ({
      id: d.id,
      subjectId: d.subjectId,
      consentId: d.consentId,
      fileName: d.fileName,
      mimeType: d.mimeType,
      fileSizeBytes: d.fileSizeBytes,
      fileSha256: d.fileSha256,
      extractionMethod: d.extractionMethod,
      sourceType: d.sourceType,
      sourceLabel: d.sourceLabel,
      documentIssuedAt: d.documentIssuedAt,
      sourceUpdatedAt: d.sourceUpdatedAt,
      reportPeriod: d.reportPeriod,
      dniMatchStatus: d.dniMatchStatus,
      providerScaleLabel: d.providerScaleLabel,
      providerScoreRaw: d.providerScoreRaw,
      providerRatingRaw: d.providerRatingRaw,
      availableCreditLines: d.availableCreditLines,
      obligationsCount: d.obligations.length,
      createdAt: d.createdAt,
    })),
    alerts,
  };
}
