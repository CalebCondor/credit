import {
  AlertOctagon,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Building2,
  CalendarClock,
  FileCheck2,
  GitCompareArrows,
  Info,
  Layers,
  Scale,
  ShieldCheck,
} from "lucide-react";
import {
  DOCUMENT_SOURCE_META,
  formatCurrency,
  formatDatePE,
  OBLIGATION_STATUS_META,
  SBS_CLASSIFICATION_META,
} from "@/lib/format";
import type { PersonalDashboardBundle } from "@/types/credit";
import { DashboardCharts } from "./DashboardCharts";

interface CreditDashboardViewProps {
  bundle: PersonalDashboardBundle;
}

export function CreditDashboardView({ bundle }: CreditDashboardViewProps) {
  const sbsMeta = SBS_CLASSIFICATION_META[bundle.worstSbsClassification];

  return (
    <div className="space-y-6">
      {/* Encabezado objetivo del historial personal */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-mono font-semibold text-slate-800">
                DNI {bundle.dniMasked}
              </span>
              {bundle.latestReportPeriod && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
                  Último periodo: {bundle.latestReportPeriod}
                </span>
              )}
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${sbsMeta.badgeClass}`}
              >
                Calificación SBS: {sbsMeta.label}
              </span>
            </div>

            <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
              {bundle.holderFullName ?? "Mi Historial Crediticio Consolidado"}
            </h1>

            <p className="text-xs text-slate-500">
              Consolidado exclusivamente desde{" "}
              <strong>{bundle.documentsCount} documento(s) importado(s)</strong> ·{" "}
              {bundle.deduplicatedCount} registro(s) duplicado(s) evitado(s) · Sin datos estimados ni inventados.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs space-y-1">
            <p className="font-semibold text-slate-800">
              Resumen de verificación documental
            </p>
            <p className="text-slate-600">
              Entidades detectadas: <strong>{bundle.entitiesCount}</strong>
            </p>
            <p className="text-slate-600">
              Días máx. de atraso reportados:{" "}
              <strong>
                {bundle.maxDaysOverdue !== null
                  ? `${bundle.maxDaysOverdue} días`
                  : "No informado"}
              </strong>
            </p>
          </div>
        </div>
      </div>

      {/* Alertas objetivas */}
      {bundle.alerts.length > 0 && (
        <div className="space-y-2.5">
          {bundle.alerts.map((alert, idx) => {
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
                key={idx}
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

      {/* KPIs consolidados */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Deuda total consolidada"
          value={formatCurrency(bundle.totalDebt, bundle.currency)}
          subtitle={
            bundle.availableCreditLines !== null
              ? `Líneas no utilizadas: ${formatCurrency(bundle.availableCreditLines)}`
              : "Líneas no utilizadas: no informadas"
          }
          icon={<Scale className="h-4 w-4 text-slate-600" />}
        />
        <KpiCard
          title="Deudas vencidas"
          value={formatCurrency(bundle.overdueDebt, bundle.currency)}
          subtitle={
            bundle.refinancedDebt > 0
              ? `Refinanciada: ${formatCurrency(bundle.refinancedDebt)}`
              : "Solo montos vencidos explícitos"
          }
          highlight={bundle.overdueDebt > 0 ? "danger" : "ok"}
          icon={<AlertTriangle className="h-4 w-4 text-rose-600" />}
        />
        <KpiCard
          title="Créditos activos / cancelados"
          value={`${bundle.activeCreditsCount} / ${bundle.closedCreditsCount}`}
          subtitle={
            bundle.undeterminedCreditsCount > 0
              ? `+ ${bundle.undeterminedCreditsCount} con estado no determinado`
              : "Todos con estado documentado"
          }
          icon={<Layers className="h-4 w-4 text-emerald-600" />}
        />
        <KpiCard
          title="Entidades y diferencias"
          value={`${bundle.entitiesCount} entidad(es)`}
          subtitle={`${bundle.discrepancies.length} diferencia(s) entre reportes`}
          icon={<Building2 className="h-4 w-4 text-blue-600" />}
        />
      </div>

      {/* Comparación entre periodos */}
      {bundle.comparison && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 mb-3">
            <GitCompareArrows className="h-4 w-4 text-slate-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              Comparación entre periodos ({bundle.comparison.previousPeriod} →{" "}
              {bundle.comparison.currentPeriod})
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <DeltaTile
              label="Variación de deuda total"
              value={formatCurrency(bundle.comparison.totalDebtDelta)}
              pct={bundle.comparison.totalDebtDeltaPct}
              inverseGood
            />
            <DeltaTile
              label="Variación de deuda vencida"
              value={formatCurrency(bundle.comparison.overdueDebtDelta)}
              rawDelta={bundle.comparison.overdueDebtDelta}
              inverseGood
            />
            <DeltaTile
              label="Cambio en créditos activos"
              value={`${bundle.comparison.activeCreditsDelta > 0 ? "+" : ""}${bundle.comparison.activeCreditsDelta}`}
              rawDelta={bundle.comparison.activeCreditsDelta}
              inverseGood
            />
          </div>
        </div>
      )}

      {/* Gráficos Recharts */}
      <DashboardCharts
        obligations={bundle.obligations}
        evolution={bundle.evolution}
        activeCreditsCount={bundle.activeCreditsCount}
        closedCreditsCount={bundle.closedCreditsCount}
        undeterminedCreditsCount={bundle.undeterminedCreditsCount}
      />

      {/* Calificación crediticia y actualización por proveedor/documento */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Calificación crediticia y fecha de actualización por fuente
          </h2>
          <p className="text-xs text-slate-500">
            Respeta la escala y fecha de emisión original de cada reporte importado.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {bundle.providerRatings.map((card) => {
            const sourceMeta = DOCUMENT_SOURCE_META[card.sourceType];
            const worstMeta = SBS_CLASSIFICATION_META[card.worstSbsInDocument];
            return (
              <div
                key={card.documentId}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold text-slate-900 truncate">
                    {card.sourceLabel}
                  </p>
                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${sourceMeta.badgeClass}`}
                  >
                    {sourceMeta.shortLabel}
                  </span>
                </div>

                <p className="text-[11px] font-mono text-slate-500 truncate">
                  {card.fileName}
                </p>

                <div className="space-y-1 pt-1 text-[11px]">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Periodo / Emisión:</span>
                    <span className="font-medium text-slate-800">
                      {card.reportPeriod} · {formatDatePE(card.documentIssuedAt)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Score / Calificación:</span>
                    <span className="font-semibold text-slate-900">
                      {[card.providerScoreRaw, card.providerRatingRaw]
                        .filter(Boolean)
                        .join(" · ") || worstMeta.shortLabel}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Obligaciones:</span>
                    <span className="font-medium text-slate-800">
                      {card.obligationsCount}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Diferencias entre reportes */}
      {bundle.discrepancies.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-white p-5 shadow-xs space-y-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              Diferencias detectadas entre reportes ({bundle.discrepancies.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs divide-y divide-slate-200">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold">Entidad</th>
                  <th className="px-3 py-2 text-left font-semibold">Campo</th>
                  <th className="px-3 py-2 text-left font-semibold">Documento A</th>
                  <th className="px-3 py-2 text-left font-semibold">Documento B</th>
                  <th className="px-3 py-2 text-left font-semibold">Nota de consolidación</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bundle.discrepancies.map((disc, idx) => (
                  <tr key={idx}>
                    <td className="px-3 py-2.5 font-medium text-slate-900">
                      {disc.entityName}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-slate-700">
                      {disc.fieldName}
                    </td>
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-slate-800">
                        {disc.sourceAValue}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {disc.sourceALabel} ({formatDatePE(disc.sourceADate)})
                      </p>
                    </td>
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-slate-800">
                        {disc.sourceBValue}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {disc.sourceBLabel} ({formatDatePE(disc.sourceBDate)})
                      </p>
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

      {/* Detalle completo de obligaciones con trazabilidad documental */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Detalle de obligaciones consolidadas ({bundle.obligations.length})
            </h2>
            <p className="text-xs text-slate-500">
              Cada registro conserva su documento original, fecha de emisión y referencia exacta.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            Sin doble conteo entre reportes
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full text-xs divide-y divide-slate-200">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 text-left font-semibold">Entidad y crédito</th>
                <th className="px-4 py-3 text-right font-semibold">Saldo pendiente</th>
                <th className="px-4 py-3 text-right font-semibold">Cuota / Original</th>
                <th className="px-4 py-3 text-left font-semibold">Estado y atraso</th>
                <th className="px-4 py-3 text-left font-semibold">Calificación</th>
                <th className="px-4 py-3 text-left font-semibold">Fuente y referencia</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {bundle.obligations.map((ob) => {
                const statusMeta = OBLIGATION_STATUS_META[ob.status];
                const obSbs = SBS_CLASSIFICATION_META[ob.sbsClassification];
                return (
                  <tr key={ob.dedupKey} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 align-top">
                      <p className="font-semibold text-slate-900">
                        {ob.entityName}
                      </p>
                      <p className="text-slate-500">{ob.creditType}</p>
                      {ob.dueAt && (
                        <p className="text-[11px] text-slate-400 flex items-center gap-1 mt-1">
                          <CalendarClock className="h-3 w-3" />
                          Venc.: {formatDatePE(ob.dueAt)}
                        </p>
                      )}
                      {ob.paymentHistory.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {ob.paymentHistory.slice(-6).map((h, i) => (
                            <span
                              key={`${h.period}-${i}`}
                              className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono border ${
                                SBS_CLASSIFICATION_META[h.sbsClassification]
                                  .badgeClass
                              }`}
                            >
                              {h.period.slice(2)}:
                              {SBS_CLASSIFICATION_META[h.sbsClassification].code}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right align-top tabular-nums">
                      <p className="font-semibold text-slate-900">
                        {formatCurrency(ob.currentBalance, ob.currency)}
                      </p>
                      {ob.overdueAmount !== null && ob.overdueAmount > 0 && (
                        <p className="text-[11px] text-rose-700 font-medium">
                          Venc.: {formatCurrency(ob.overdueAmount, ob.currency)}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right align-top tabular-nums text-slate-600">
                      <p>
                        Cuota:{" "}
                        {ob.monthlyInstallment !== null
                          ? formatCurrency(ob.monthlyInstallment, ob.currency)
                          : "No informada"}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Orig.:{" "}
                        {ob.originalAmount !== null
                          ? formatCurrency(ob.originalAmount, ob.currency)
                          : "No informado"}
                      </p>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <span
                        className={`inline-flex rounded-md border px-2 py-0.5 font-semibold ${statusMeta.badgeClass}`}
                      >
                        {statusMeta.label}
                      </span>
                      <p className="text-[11px] text-slate-500 mt-1">
                        Atraso:{" "}
                        {ob.daysOverdue !== null
                          ? `${ob.daysOverdue} día(s)`
                          : "No informado"}
                      </p>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <span
                        className={`inline-flex rounded-md border px-2 py-0.5 font-semibold ${obSbs.badgeClass}`}
                      >
                        {obSbs.code} · {obSbs.shortLabel}
                      </span>
                      {ob.providerRatingRaw && (
                        <p className="text-[11px] text-slate-500 mt-1">
                          Doc.: {ob.providerRatingRaw}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 align-top space-y-1">
                      <div className="flex items-center gap-1.5">
                        <FileCheck2 className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                        <span className="font-semibold text-slate-800">
                          {ob.primarySourceLabel}
                        </span>
                      </div>
                      <p className="text-[11px] font-mono text-slate-500">
                        {ob.primaryReference}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Emisión: {formatDatePE(ob.primaryDocumentDate)}
                      </p>
                      {ob.provenance.length > 1 && (
                        <p className="text-[10px] font-semibold text-emerald-700">
                          Confirmado en {ob.provenance.length} reportes (sin doble conteo)
                        </p>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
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
