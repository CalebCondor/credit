import "server-only";
import { decryptSensitive, encryptSensitive } from "@/lib/crypto";
import { query, withTransaction } from "@/lib/db";
import { maskDni } from "@/lib/format";
import type {
  ConsolidatedObligation,
  ConsolidatedReportDetail,
  CreditHealthBand,
  CreditQueryListItem,
  CreditQueryStatus,
  DataOrigin,
  ObligationStatus,
  PaymentStatus,
  PeriodEvolutionPoint,
  ProviderCode,
  ProviderSnapshotResult,
  ProviderStatus,
  QueryMode,
  ReportDiscrepancy,
  SbsClassification,
} from "@/types/credit";

export interface PersistCreditExecutionInput {
  subjectId: string;
  consentId: string;
  requesterHash: string;
  reportPeriod: string;
  queryMode: QueryMode;
  status: CreditQueryStatus;
  providersRequested: ProviderCode[];
  providersSucceeded: ProviderCode[];
  providersUnconfigured: ProviderCode[];
  providersFailed: ProviderCode[];
  summaryMessage: string;
  snapshots: ProviderSnapshotResult[];
  consolidated: {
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
  };
}

export async function persistCreditExecution(
  input: PersistCreditExecutionInput
): Promise<{ queryId: string; reportId: string }> {
  return withTransaction(async (client) => {
    const queryRes = await client.query<{ id: string }>(
      `INSERT INTO credit_queries (
         subject_id, consent_id, requested_by_user_id, requester_hash, report_period,
         query_mode, status, providers_requested, providers_succeeded,
         providers_unconfigured, providers_failed, summary_message
       )
       VALUES ($1, $2, NULL, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING id`,
      [
        input.subjectId,
        input.consentId,
        input.requesterHash,
        input.reportPeriod,
        input.queryMode,
        input.status,
        input.providersRequested,
        input.providersSucceeded,
        input.providersUnconfigured,
        input.providersFailed,
        input.summaryMessage,
      ]
    );
    const queryId = queryRes.rows[0].id;

    for (const snap of input.snapshots) {
      const rawPayloadEncrypted = snap.rawPayload
        ? encryptSensitive(JSON.stringify(snap.rawPayload))
        : null;

      await client.query(
        `INSERT INTO provider_snapshots (
           query_id, subject_id, provider_code, provider_name, data_origin,
           status, provider_scale_label, provider_score_raw, provider_rating_raw,
           report_period, source_updated_at, raw_payload_encrypted, error_message
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
        [
          queryId,
          input.subjectId,
          snap.providerCode,
          snap.providerName,
          snap.dataOrigin,
          snap.status,
          snap.providerScaleLabel,
          snap.providerScoreRaw,
          snap.providerRatingRaw,
          snap.reportPeriod,
          snap.sourceUpdatedAt,
          rawPayloadEncrypted,
          snap.errorMessage ?? null,
        ]
      );
    }

    const reportRes = await client.query<{ id: string }>(
      `INSERT INTO consolidated_reports (
         query_id, subject_id, report_period, currency,
         total_debt, overdue_debt, refinanced_debt, available_credit_lines,
         entities_count, active_credits_count, closed_credits_count,
         max_days_overdue, worst_sbs_classification, health_score, health_band,
         deduplicated_count, discrepancies_count, last_source_update
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
       RETURNING id`,
      [
        queryId,
        input.subjectId,
        input.reportPeriod,
        input.consolidated.currency,
        input.consolidated.totalDebt,
        input.consolidated.overdueDebt,
        input.consolidated.refinancedDebt,
        input.consolidated.availableCreditLines,
        input.consolidated.entitiesCount,
        input.consolidated.activeCreditsCount,
        input.consolidated.closedCreditsCount,
        input.consolidated.maxDaysOverdue,
        input.consolidated.worstSbsClassification,
        input.consolidated.healthScore,
        input.consolidated.healthBand,
        input.consolidated.deduplicatedCount,
        input.consolidated.discrepancies.length,
        input.consolidated.lastSourceUpdate,
      ]
    );
    const reportId = reportRes.rows[0].id;

    for (const ob of input.consolidated.obligations) {
      const obRes = await client.query<{ id: string }>(
        `INSERT INTO credit_obligations (
           report_id, dedup_key, entity_canonical_code, entity_name, credit_type,
           currency, original_amount, current_balance, overdue_amount, monthly_installment,
           status, contracted_at, due_at, days_overdue, sbs_classification,
           provider_rating_raw, provider_scale_raw, primary_provider_code,
           contributing_providers, data_origin, source_updated_at
         )
         VALUES (
           $1, $2, $3, $4, $5,
           $6, $7, $8, $9, $10,
           $11, $12, $13, $14, $15,
           $16, $17, $18,
           $19, $20, $21
         )
         RETURNING id`,
        [
          reportId,
          ob.dedupKey,
          ob.entityCanonicalCode,
          ob.entityName,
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
          ob.primaryProviderCode,
          ob.contributingProviders,
          ob.dataOrigin,
          ob.sourceUpdatedAt,
        ]
      );
      const obligationId = obRes.rows[0].id;

      for (const hist of ob.paymentHistory) {
        await client.query(
          `INSERT INTO obligation_payment_history (
             obligation_id, period, sbs_classification, days_overdue,
             balance, payment_status, source_provider_code
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            obligationId,
            hist.period,
            hist.sbsClassification,
            hist.daysOverdue,
            hist.balance,
            hist.paymentStatus,
            hist.sourceProviderCode,
          ]
        );
      }
    }

    for (const disc of input.consolidated.discrepancies) {
      await client.query(
        `INSERT INTO report_discrepancies (
           report_id, dedup_key, entity_name, field_name, severity,
           provider_a_code, provider_a_value, provider_b_code, provider_b_value,
           resolution_note
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          reportId,
          disc.dedupKey,
          disc.entityName,
          disc.fieldName,
          disc.severity,
          disc.providerACode,
          disc.providerAValue,
          disc.providerBCode,
          disc.providerBValue,
          disc.resolutionNote,
        ]
      );
    }

    return { queryId, reportId };
  });
}

function buildReportAlerts(params: {
  overdueDebt: number;
  refinancedDebt: number;
  maxDaysOverdue: number;
  worstSbsClassification: SbsClassification;
  discrepanciesCount: number;
  unconfiguredProvidersCount: number;
  obligationsCount: number;
}): ConsolidatedReportDetail["alerts"] {
  const alerts: ConsolidatedReportDetail["alerts"] = [];

  if (
    params.worstSbsClassification === "PERDIDA" ||
    params.worstSbsClassification === "DUDOSO"
  ) {
    alerts.push({
      severity: "CRITICAL",
      title: `Calificación crítica detectada (${params.worstSbsClassification})`,
      description:
        "Según la Resolución SBS N.° 11356-2008, una calificación Dudoso o Pérdida puede activar alineamiento sistémico en otras entidades financieras.",
    });
  } else if (
    params.worstSbsClassification === "DEFICIENTE" ||
    params.worstSbsClassification === "CPP"
  ) {
    alerts.push({
      severity: "WARNING",
      title: `Alerta preventiva de morosidad (${params.worstSbsClassification})`,
      description: `Se registran atrasos de hasta ${params.maxDaysOverdue} días. Regularizar las cuotas evita deterioro en el puntaje crediticio.`,
    });
  }

  if (params.overdueDebt > 0) {
    alerts.push({
      severity: "CRITICAL",
      title: "Deuda vencida activa",
      description: `Existe saldo vencido exigible por S/ ${params.overdueDebt.toFixed(2)}.`,
    });
  }

  if (params.refinancedDebt > 0) {
    alerts.push({
      severity: "WARNING",
      title: "Obligaciones refinanciadas registradas",
      description: `Se detectaron créditos refinanciados por S/ ${params.refinancedDebt.toFixed(2)}.`,
    });
  }

  if (params.discrepanciesCount > 0) {
    alerts.push({
      severity: "WARNING",
      title: `${params.discrepanciesCount} discrepancia(s) entre fuentes`,
      description:
        "El motor de consolidación detectó diferencias de saldo o calificación entre centrales. Revisa el panel de discrepancias para solicitar rectificación ARCO si corresponde.",
    });
  }

  if (params.unconfiguredProvidersCount > 0 && params.obligationsCount === 0) {
    alerts.push({
      severity: "INFO",
      title: "Fuentes B2B pendientes de credenciales oficiales",
      description:
        "Ningún proveedor B2B tenía credenciales activas para esta consulta. Configura tus convenios en el servidor o carga el Reporte de Deudas oficial descargado por el titular.",
    });
  }

  return alerts;
}

export async function getConsolidatedReportById(params: {
  reportId: string;
  requesterHash: string;
}): Promise<ConsolidatedReportDetail | null> {
  const headerRes = await query<{
    id: string;
    query_id: string;
    subject_id: string;
    report_period: string;
    currency: string;
    total_debt: string;
    overdue_debt: string;
    refinanced_debt: string;
    available_credit_lines: string;
    entities_count: number;
    active_credits_count: number;
    closed_credits_count: number;
    max_days_overdue: number;
    worst_sbs_classification: SbsClassification;
    health_score: number;
    health_band: CreditHealthBand;
    deduplicated_count: number;
    discrepancies_count: number;
    last_source_update: Date | null;
    generated_at: Date;
    dni_last4: string;
    full_name_encrypted: string | null;
    query_status: CreditQueryStatus;
    query_mode: QueryMode;
    summary_message: string | null;
    providers_unconfigured: string[];
  }>(
    `SELECT
       r.*,
       s.dni_last4,
       s.full_name_encrypted,
       q.status AS query_status,
       q.query_mode,
       q.summary_message,
       q.providers_unconfigured
     FROM consolidated_reports r
     INNER JOIN credit_queries q ON q.id = r.query_id
     INNER JOIN credit_subjects s ON s.id = r.subject_id
     WHERE r.id = $1
       AND q.requester_hash = $2
     LIMIT 1`,
    [params.reportId, params.requesterHash]
  );

  const row = headerRes.rows[0];
  if (!row) return null;

  const [snapshotsRes, obligationsRes, discrepanciesRes] = await Promise.all([
    query<{
      id: string;
      provider_code: ProviderCode;
      provider_name: string;
      data_origin: DataOrigin;
      status: ProviderStatus;
      provider_scale_label: string | null;
      provider_score_raw: string | null;
      provider_rating_raw: string | null;
      source_updated_at: Date | null;
      error_message: string | null;
    }>(
      `SELECT id, provider_code, provider_name, data_origin, status,
              provider_scale_label, provider_score_raw, provider_rating_raw,
              source_updated_at, error_message
       FROM provider_snapshots
       WHERE query_id = $1
       ORDER BY fetched_at ASC`,
      [row.query_id]
    ),
    query<{
      id: string;
      dedup_key: string;
      entity_canonical_code: string;
      entity_name: string;
      credit_type: string;
      currency: "PEN" | "USD";
      original_amount: string | null;
      current_balance: string;
      overdue_amount: string;
      monthly_installment: string | null;
      status: ObligationStatus;
      contracted_at: Date | null;
      due_at: Date | null;
      days_overdue: number;
      sbs_classification: SbsClassification;
      provider_rating_raw: string | null;
      provider_scale_raw: string | null;
      primary_provider_code: ProviderCode;
      contributing_providers: ProviderCode[];
      data_origin: DataOrigin;
      source_updated_at: Date | null;
    }>(
      `SELECT *
       FROM credit_obligations
       WHERE report_id = $1
       ORDER BY current_balance DESC, entity_name ASC`,
      [row.id]
    ),
    query<{
      id: string;
      dedup_key: string;
      entity_name: string;
      field_name: string;
      severity: "LOW" | "MEDIUM" | "HIGH";
      provider_a_code: ProviderCode;
      provider_a_value: string;
      provider_b_code: ProviderCode;
      provider_b_value: string;
      resolution_note: string;
    }>(
      `SELECT *
       FROM report_discrepancies
       WHERE report_id = $1
       ORDER BY severity DESC, detected_at ASC`,
      [row.id]
    ),
  ]);

  const obligationIds = obligationsRes.rows.map((o) => o.id);
  const historyByObligation = new Map<
    string,
    ConsolidatedObligation["paymentHistory"]
  >();

  if (obligationIds.length > 0) {
    const historyRes = await query<{
      obligation_id: string;
      period: string;
      sbs_classification: SbsClassification;
      days_overdue: number;
      balance: string;
      payment_status: PaymentStatus;
      source_provider_code: ProviderCode;
    }>(
      `SELECT obligation_id, period, sbs_classification, days_overdue,
              balance, payment_status, source_provider_code
       FROM obligation_payment_history
       WHERE obligation_id = ANY($1::uuid[])
       ORDER BY period ASC`,
      [obligationIds]
    );

    for (const h of historyRes.rows) {
      const list = historyByObligation.get(h.obligation_id) ?? [];
      list.push({
        period: h.period,
        sbsClassification: h.sbs_classification,
        daysOverdue: h.days_overdue,
        balance: Number(h.balance),
        paymentStatus: h.payment_status,
        sourceProviderCode: h.source_provider_code,
      });
      historyByObligation.set(h.obligation_id, list);
    }
  }

  const totalDebt = Number(row.total_debt);
  const overdueDebt = Number(row.overdue_debt);
  const refinancedDebt = Number(row.refinanced_debt);

  return {
    id: row.id,
    queryId: row.query_id,
    subjectId: row.subject_id,
    dniMasked: maskDni(row.dni_last4),
    holderFullName: row.full_name_encrypted
      ? decryptSensitive(row.full_name_encrypted)
      : null,
    reportPeriod: row.report_period,
    currency: row.currency,
    totalDebt,
    overdueDebt,
    refinancedDebt,
    availableCreditLines: Number(row.available_credit_lines),
    entitiesCount: row.entities_count,
    activeCreditsCount: row.active_credits_count,
    closedCreditsCount: row.closed_credits_count,
    maxDaysOverdue: row.max_days_overdue,
    worstSbsClassification: row.worst_sbs_classification,
    healthScore: row.health_score,
    healthBand: row.health_band,
    deduplicatedCount: row.deduplicated_count,
    discrepanciesCount: row.discrepancies_count,
    lastSourceUpdate: row.last_source_update?.toISOString() ?? null,
    generatedAt: row.generated_at.toISOString(),
    queryStatus: row.query_status,
    queryMode: row.query_mode,
    summaryMessage: row.summary_message,
    snapshots: snapshotsRes.rows.map((s) => ({
      id: s.id,
      providerCode: s.provider_code,
      providerName: s.provider_name,
      dataOrigin: s.data_origin,
      status: s.status,
      providerScaleLabel: s.provider_scale_label,
      providerScoreRaw: s.provider_score_raw,
      providerRatingRaw: s.provider_rating_raw,
      sourceUpdatedAt: s.source_updated_at?.toISOString() ?? null,
      errorMessage: s.error_message,
    })),
    obligations: obligationsRes.rows.map((o) => ({
      id: o.id,
      dedupKey: o.dedup_key,
      entityCanonicalCode: o.entity_canonical_code,
      entityName: o.entity_name,
      creditType: o.credit_type,
      currency: o.currency,
      originalAmount:
        o.original_amount !== null ? Number(o.original_amount) : null,
      currentBalance: Number(o.current_balance),
      overdueAmount: Number(o.overdue_amount),
      monthlyInstallment:
        o.monthly_installment !== null ? Number(o.monthly_installment) : null,
      status: o.status,
      contractedAt: o.contracted_at
        ? o.contracted_at.toISOString().slice(0, 10)
        : null,
      dueAt: o.due_at ? o.due_at.toISOString().slice(0, 10) : null,
      daysOverdue: o.days_overdue,
      sbsClassification: o.sbs_classification,
      providerRatingRaw: o.provider_rating_raw,
      providerScaleRaw: o.provider_scale_raw,
      primaryProviderCode: o.primary_provider_code,
      contributingProviders: o.contributing_providers,
      dataOrigin: o.data_origin,
      sourceUpdatedAt: o.source_updated_at?.toISOString() ?? null,
      paymentHistory: historyByObligation.get(o.id) ?? [],
    })),
    discrepancies: discrepanciesRes.rows.map((d) => ({
      id: d.id,
      dedupKey: d.dedup_key,
      entityName: d.entity_name,
      fieldName: d.field_name,
      severity: d.severity,
      providerACode: d.provider_a_code,
      providerAValue: d.provider_a_value,
      providerBCode: d.provider_b_code,
      providerBValue: d.provider_b_value,
      resolutionNote: d.resolution_note,
    })),
    alerts: buildReportAlerts({
      overdueDebt,
      refinancedDebt,
      maxDaysOverdue: row.max_days_overdue,
      worstSbsClassification: row.worst_sbs_classification,
      discrepanciesCount: row.discrepancies_count,
      unconfiguredProvidersCount: row.providers_unconfigured?.length ?? 0,
      obligationsCount: obligationsRes.rows.length,
    }),
  };
}

export async function getLatestReportIdForRequester(params: {
  requesterHash: string;
  subjectId?: string;
}): Promise<string | null> {
  const res = await query<{ id: string }>(
    `SELECT r.id
     FROM consolidated_reports r
     INNER JOIN credit_queries q ON q.id = r.query_id
     WHERE q.requester_hash = $1
       AND ($2::uuid IS NULL OR r.subject_id = $2::uuid)
     ORDER BY r.generated_at DESC
     LIMIT 1`,
    [params.requesterHash, params.subjectId ?? null]
  );
  return res.rows[0]?.id ?? null;
}

export async function getSubjectPeriodEvolution(
  subjectId: string
): Promise<PeriodEvolutionPoint[]> {
  const res = await query<{
    report_period: string;
    total_debt: string;
    overdue_debt: string;
    refinanced_debt: string;
    active_credits_count: number;
    closed_credits_count: number;
    health_score: number;
    worst_sbs_classification: SbsClassification;
  }>(
    `SELECT DISTINCT ON (report_period)
       report_period,
       total_debt,
       overdue_debt,
       refinanced_debt,
       active_credits_count,
       closed_credits_count,
       health_score,
       worst_sbs_classification
     FROM consolidated_reports
     WHERE subject_id = $1
     ORDER BY report_period DESC, generated_at DESC
     LIMIT 24`,
    [subjectId]
  );

  return res.rows
    .map((r) => ({
      reportPeriod: r.report_period,
      totalDebt: Number(r.total_debt),
      overdueDebt: Number(r.overdue_debt),
      refinancedDebt: Number(r.refinanced_debt),
      activeCreditsCount: r.active_credits_count,
      closedCreditsCount: r.closed_credits_count,
      healthScore: r.health_score,
      worstSbsClassification: r.worst_sbs_classification,
    }))
    .reverse();
}

export async function listCreditQueries(params: {
  requesterHash: string;
  limit?: number;
}): Promise<CreditQueryListItem[]> {
  const res = await query<{
    id: string;
    report_id: string | null;
    subject_id: string;
    dni_last4: string;
    full_name_encrypted: string | null;
    report_period: string;
    query_mode: QueryMode;
    status: CreditQueryStatus;
    providers_requested: string[];
    providers_succeeded: string[];
    providers_unconfigured: string[];
    summary_message: string | null;
    executed_at: Date;
  }>(
    `SELECT
       q.id,
       r.id AS report_id,
       q.subject_id,
       s.dni_last4,
       s.full_name_encrypted,
       q.report_period,
       q.query_mode,
       q.status,
       q.providers_requested,
       q.providers_succeeded,
       q.providers_unconfigured,
       q.summary_message,
       q.executed_at
     FROM credit_queries q
     INNER JOIN credit_subjects s ON s.id = q.subject_id
     LEFT JOIN consolidated_reports r ON r.query_id = q.id
     WHERE q.requester_hash = $1
     ORDER BY q.executed_at DESC
     LIMIT $2`,
    [params.requesterHash, params.limit ?? 30]
  );

  return res.rows.map((r) => ({
    id: r.id,
    reportId: r.report_id,
    subjectId: r.subject_id,
    dniMasked: maskDni(r.dni_last4),
    holderFullName: r.full_name_encrypted
      ? decryptSensitive(r.full_name_encrypted)
      : null,
    reportPeriod: r.report_period,
    queryMode: r.query_mode,
    status: r.status,
    providersRequested: r.providers_requested,
    providersSucceeded: r.providers_succeeded,
    providersUnconfigured: r.providers_unconfigured,
    summaryMessage: r.summary_message,
    executedAt: r.executed_at.toISOString(),
  }));
}
