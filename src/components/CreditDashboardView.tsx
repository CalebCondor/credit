import {
  AlertOctagon,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Building2,
  CalendarClock,
  CheckCircle2,
  GitCompareArrows,
  Info,
  Layers,
  Scale,
  ShieldCheck,
} from "lucide-react";
import {
  DATA_ORIGIN_META,
  formatCurrency,
  formatDatePE,
  formatDateTimePE,
  HEALTH_BAND_META,
  OBLIGATION_STATUS_LABELS,
  SBS_CLASSIFICATION_META,
} from "@/lib/format";
import type {
  ConsolidatedReportDetail,
  PeriodComparison,
  PeriodEvolutionPoint,
} from "@/types/credit";
import { DashboardCharts } from "./DashboardCharts";

interface CreditDashboardViewProps {
  report: ConsolidatedReportDetail;
  evolution: PeriodEvolutionPoint[];
  comparison: PeriodComparison | null;
}

export function CreditDashboardView({
  report,
  evolution,
  comparison,
}: CreditDashboardViewProps) {
  const sbsMeta = SBS_CLASSIFICATION_META[report.worstSbsClassification];
  const healthMeta = HEALTH_BAND_META[report.healthBand];

  return (
    <div className="space-y-6">
      {/* Encabezado del Informe + Indicador de Salud Crediticia */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-mono font-semibold text-slate-800">
                DNI {report.dniMasked}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
                Periodo {report.reportPeriod}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${sbsMeta.badgeClass}`}
              >
                SBS {sbsMeta.code}: {sbsMeta.label}
              </span>
            </div>

            <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
              {report.holderFullName ?? "Informe Crediticio Consolidado"}
            </h1>

            <p className="text-xs text-slate-500">
              Generado el {formatDateTimePE(report.generatedAt)} · Última actualización de fuente:{" "}
              <strong>{formatDateTimePE(report.lastSourceUpdate)}</strong> ·{" "}
              {report.deduplicatedCount} registro(s) duplicado(s) depurado(s)
            </p>
            {report.summaryMessage && (
              <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 max-w-3xl">
                {report.summaryMessage}
              </p>
            )}
          </div>

          {/* Indicador de salud crediticia */}
          <div className="w-full lg:w-80 rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Salud Crediticia
              </span>
              <span className="text-2xl font-bold tabular-nums text-slate-900">
                {report.healthBand === "SIN_DATOS"
                  ? "—"
                  : `${report.healthScore}/100`}
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-200 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${healthMeta.barClass}`}
                style={{
                  width: `${report.healthBand === "SIN_DATOS" ? 0 : report.healthScore}%`,
                }}
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span
                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${healthMeta.badgeClass}`}
              >
                {healthMeta.label}
              </span>
              <span className="text-[11px] text-slate-500">
                Atraso máx.: {report.maxDaysOverdue}d
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Alertas de morosidad y estado */}
      {report.alerts.length > 0 && (
        <div className="space-y-2.5">
          {report.alerts.map((alert, index) => {
            const styles =
              alert.severity === "CRITICAL"
                ? "border-red-200 bg-red-50 text-red-950"
                : alert.severity === "WARNING"
                  ? "border-amber-200 bg-amber-50 text-amber-950"
                  : "border-blue-200 bg-blue-50 text-blue-950";
            const Icon =
              alert.severity === "CRITICAL"
                ? AlertOctagon
                : alert.severity === "WARNING"
                  ? AlertTriangle
                  : Info;

            return (
              <div
                key={index}
                className={`rounded-xl border px-4 py-3 flex items-start gap-3 ${styles}`}
              >
                <Icon className="h-4 w-4 shrink-0 mt-0.5" />
                <div className="text-xs space-y-0.5">
                  <p className="font-semibold">{alert.title}</p>
                  <p className="opacity-90">{alert.description}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Resumen financiero (KPIs consolidados sin duplicación) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Deuda total consolidada"
          value={formatCurrency(report.totalDebt, report.currency)}
          subtitle={`Líneas no utilizadas: ${formatCurrency(report.availableCreditLines, report.currency)}`}
          icon={<Scale className="h-4 w-4 text-slate-600" />}
        />
        <KpiCard
          title="Deuda vencida"
          value={formatCurrency(report.overdueDebt, report.currency)}
          subtitle={`Días máx. de atraso: ${report.maxDaysOverdue} días`}
          highlight={report.overdueDebt > 0 ? "danger" : "ok"}
          icon={<AlertTriangle className="h-4 w-4 text-rose-600" />}
        />
        <KpiCard
          title="Deuda refinanciada"
          value={formatCurrency(report.refinancedDebt, report.currency)}
          subtitle={`Entidades reportantes: ${report.entitiesCount}`}
          icon={<Building2 className="h-4 w-4 text-amber-600" />}
        />
        <KpiCard
          title="Créditos activos / cancelados"
          value={`${report.activeCreditsCount} / ${report.closedCreditsCount}`}
          subtitle={`Discrepancias detectadas: ${report.discrepanciesCount}`}
          icon={<Layers className="h-4 w-4 text-emerald-600" />}
        />
      </div>

      {/* Comparación entre periodos */}
      {comparison && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 mb-3">
            <GitCompareArrows className="h-4 w-4 text-slate-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              Comparación entre periodos ({comparison.previousPeriod} →{" "}
              {comparison.currentPeriod})
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <DeltaTile
              label="Variación de deuda total"
              value={formatCurrency(comparison.totalDebtDelta)}
              pct={comparison.totalDebtDeltaPct}
              inverseGood
            />
            <DeltaTile
              label="Variación deuda vencida"
              value={formatCurrency(comparison.overdueDebtDelta)}
              rawDelta={comparison.overdueDebtDelta}
              inverseGood
            />
            <DeltaTile
              label="Cambio en créditos activos"
              value={`${comparison.activeCreditsDelta > 0 ? "+" : ""}${comparison.activeCreditsDelta}`}
              rawDelta={comparison.activeCreditsDelta}
              inverseGood
            />
            <DeltaTile
              label="Variación salud crediticia"
              value={`${comparison.healthScoreDelta > 0 ? "+" : ""}${comparison.healthScoreDelta} pts`}
              rawDelta={comparison.healthScoreDelta}
            />
          </div>
        </div>
      )}

      {/* Gráficos Recharts */}
      <DashboardCharts
        obligations={report.obligations}
        evolution={evolution}
        activeCreditsCount={report.activeCreditsCount}
        closedCreditsCount={report.closedCreditsCount}
      />

      {/* Escalas y estado de fuentes consultadas (procedencia) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Fuentes consultadas, procedencia y escalas nativas
          </h2>
          <p className="text-xs text-slate-500">
            Se respeta la clasificación y escala propia de cada proveedor diferenciando origen oficial, privado e histórico.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {report.snapshots.map((snap) => {
            const originMeta = DATA_ORIGIN_META[snap.dataOrigin];
            return (
              <div
                key={snap.id}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-900">
                    {snap.providerName}
                  </p>
                  <span
                    className={`shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${originMeta.badgeClass}`}
                  >
                    {originMeta.label}
                  </span>
                </div>

                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-500">Estado:</span>
                  <span
                    className={`font-semibold ${
                      snap.status === "SUCCESS"
                        ? "text-emerald-700"
                        : snap.status === "NOT_CONFIGURED"
                          ? "text-amber-700"
                          : "text-rose-700"
                    }`}
                  >
                    {snap.status}
                  </span>
                </div>

                {snap.providerScaleLabel && (
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-500">Escala:</span>
                    <span className="font-medium text-slate-800">
                      {snap.providerScaleLabel}
                    </span>
                  </div>
                )}

                {(snap.providerScoreRaw || snap.providerRatingRaw) && (
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-500">Score / Calificación:</span>
                    <span className="font-semibold text-slate-900">
                      {[snap.providerScoreRaw, snap.providerRatingRaw]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-500">Actualización:</span>
                  <span className="text-slate-700">
                    {formatDateTimePE(snap.sourceUpdatedAt)}
                  </span>
                </div>

                {snap.errorMessage && (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md p-2">
                    {snap.errorMessage}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Panel de discrepancias detectadas por el motor de consolidación */}
      {report.discrepancies.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-white p-5 shadow-xs space-y-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              Discrepancias detectadas entre fuentes ({report.discrepancies.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs divide-y divide-slate-200">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold">Entidad</th>
                  <th className="px-3 py-2 text-left font-semibold">Campo</th>
                  <th className="px-3 py-2 text-left font-semibold">Fuente A</th>
                  <th className="px-3 py-2 text-left font-semibold">Fuente B</th>
                  <th className="px-3 py-2 text-left font-semibold">Resolución aplicada</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.discrepancies.map((disc, idx) => (
                  <tr key={disc.id ?? idx}>
                    <td className="px-3 py-2.5 font-medium text-slate-900">
                      {disc.entityName}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-slate-700">
                      {disc.fieldName}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="font-semibold">{disc.providerACode}:</span>{" "}
                      {disc.providerAValue}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="font-semibold">{disc.providerBCode}:</span>{" "}
                      {disc.providerBValue}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">
                      {disc.resolutionNote}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Detalle completo de obligaciones */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Detalle de obligaciones consolidadas ({report.obligations.length})
            </h2>
            <p className="text-xs text-slate-500">
              Incluye procedencia por proveedor, clasificación SBS oficial, escala nativa e historial mensual de pagos.
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            <span>Sin doble conteo entre centrales</span>
          </div>
        </div>

        {report.obligations.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No existen obligaciones registradas en este informe consolidado.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs divide-y divide-slate-200">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold">Entidad y tipo</th>
                  <th className="px-4 py-3 text-right font-semibold">Monto original</th>
                  <th className="px-4 py-3 text-right font-semibold">Saldo pendiente</th>
                  <th className="px-4 py-3 text-right font-semibold">Cuota mensual</th>
                  <th className="px-4 py-3 text-left font-semibold">Estado / Fechas</th>
                  <th className="px-4 py-3 text-left font-semibold">Calificación SBS</th>
                  <th className="px-4 py-3 text-left font-semibold">Procedencia</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.obligations.map((ob) => {
                  const obSbs = SBS_CLASSIFICATION_META[ob.sbsClassification];
                  const origin = DATA_ORIGIN_META[ob.dataOrigin];
                  return (
                    <tr key={ob.id ?? ob.dedupKey} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 align-top">
                        <p className="font-semibold text-slate-900">
                          {ob.entityName}
                        </p>
                        <p className="text-slate-500">{ob.creditType}</p>
                        {ob.paymentHistory.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {ob.paymentHistory.slice(-6).map((h) => (
                              <span
                                key={`${h.period}-${h.sourceProviderCode}`}
                                title={`${h.period}: ${h.paymentStatus} (${h.daysOverdue}d atraso)`}
                                className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono border ${
                                  SBS_CLASSIFICATION_META[h.sbsClassification]
                                    .badgeClass
                                }`}
                              >
                                {h.period.slice(2)}:{SBS_CLASSIFICATION_META[h.sbsClassification].code}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right align-top tabular-nums text-slate-700">
                        {ob.originalAmount !== null
                          ? formatCurrency(ob.originalAmount, ob.currency)
                          : "—"}
                      </td>
                      <td className="px-4 py-3 text-right align-top tabular-nums">
                        <p className="font-semibold text-slate-900">
                          {formatCurrency(ob.currentBalance, ob.currency)}
                        </p>
                        {ob.overdueAmount > 0 && (
                          <p className="text-[11px] text-rose-700 font-medium">
                            Venc.: {formatCurrency(ob.overdueAmount, ob.currency)}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right align-top tabular-nums text-slate-700">
                        {ob.monthlyInstallment !== null
                          ? formatCurrency(ob.monthlyInstallment, ob.currency)
                          : "—"}
                      </td>
                      <td className="px-4 py-3 align-top">
                        <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-800">
                          {OBLIGATION_STATUS_LABELS[ob.status]}
                        </span>
                        {ob.daysOverdue > 0 && (
                          <span className="ml-1.5 text-rose-700 font-semibold">
                            {ob.daysOverdue}d atraso
                          </span>
                        )}
                        <div className="mt-1 text-[11px] text-slate-500 space-y-0.5">
                          <p className="flex items-center gap-1">
                            <CalendarClock className="h-3 w-3" />
                            Inicio: {formatDatePE(ob.contractedAt)}
                          </p>
                          <p>Venc.: {formatDatePE(ob.dueAt)}</p>
                        </div>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 font-semibold ${obSbs.badgeClass}`}
                        >
                          {obSbs.code} · {obSbs.shortLabel}
                        </span>
                        {ob.providerRatingRaw && (
                          <p className="text-[11px] text-slate-500 mt-1">
                            Proveedor: {ob.providerRatingRaw}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${origin.badgeClass}`}
                        >
                          {origin.label}
                        </span>
                        <p className="text-[11px] font-mono text-slate-600 mt-1">
                          {ob.contributingProviders.join(", ")}
                        </p>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Referencia de escalas oficiales SBS */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2 mb-3">
          <CheckCircle2 className="h-4 w-4 text-slate-700" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
            Referencia de Clasificación Crediticia Oficial (Resolución SBS N.° 11356-2008)
          </h3>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {(
            ["NORMAL", "CPP", "DEFICIENTE", "DUDOSO", "PERDIDA"] as const
          ).map((key) => {
            const meta = SBS_CLASSIFICATION_META[key];
            return (
              <div
                key={key}
                className={`rounded-xl border p-3 ${meta.badgeClass}`}
              >
                <p className="text-xs font-bold">
                  {meta.code} · {meta.shortLabel}
                </p>
                <p className="text-[11px] opacity-85 mt-0.5">
                  Atraso consumo: {meta.daysRange}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function KpiCard({
  title,
  value,
  subtitle,
  icon,
  highlight,
}: {
  title: string;
  value: string;
  subtitle: string;
  icon: React.ReactNode;
  highlight?: "danger" | "ok";
}) {
  return (
    <div
      className={`rounded-2xl border p-5 shadow-xs bg-white ${
        highlight === "danger" ? "border-rose-200" : "border-slate-200"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-500">{title}</span>
        {icon}
      </div>
      <p className="text-xl font-bold tabular-nums text-slate-900 mt-2">
        {value}
      </p>
      <p className="text-[11px] text-slate-500 mt-1">{subtitle}</p>
    </div>
  );
}

function DeltaTile({
  label,
  value,
  pct,
  rawDelta,
  inverseGood,
}: {
  label: string;
  value: string;
  pct?: number | null;
  rawDelta?: number;
  inverseGood?: boolean;
}) {
  const numeric = rawDelta ?? pct ?? 0;
  const isPositive = numeric > 0;
  const isNeutral = numeric === 0;
  const isGood = isNeutral
    ? true
    : inverseGood
      ? numeric < 0
      : numeric > 0;

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
      <p className="text-slate-500">{label}</p>
      <div className="mt-1 flex items-center gap-1.5">
        {!isNeutral &&
          (isPositive ? (
            <ArrowUpRight
              className={`h-4 w-4 ${isGood ? "text-emerald-600" : "text-rose-600"}`}
            />
          ) : (
            <ArrowDownRight
              className={`h-4 w-4 ${isGood ? "text-emerald-600" : "text-rose-600"}`}
            />
          ))}
        <span className="text-sm font-bold tabular-nums text-slate-900">
          {value}
        </span>
        {pct !== undefined && pct !== null && (
          <span className="text-[11px] text-slate-500">
            ({pct > 0 ? "+" : ""}
            {pct}%)
          </span>
        )}
      </div>
    </div>
  );
}
