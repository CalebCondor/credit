import Link from "next/link";
import { ArrowRight, FileSearch, PlusCircle } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { CreditDashboardView } from "@/components/CreditDashboardView";
import { SetupBanner } from "@/components/SetupBanner";
import { checkDatabaseHealth } from "@/lib/db";
import { formatDateTimePE } from "@/lib/format";
import { getVisitorContext } from "@/lib/visitor";
import {
  getLatestReportIdForRequester,
  listCreditQueries,
} from "@/repositories/credit-reports.repository";
import { getReportDashboardBundle } from "@/services/credit-query.service";

export const dynamic = "force-dynamic";

export default async function DashboardPage(props: {
  searchParams: Promise<{ reportId?: string }>;
}) {
  const [{ reportId: requestedReportId }, dbHealth, visitor] = await Promise.all([
    props.searchParams,
    checkDatabaseHealth(),
    getVisitorContext(),
  ]);

  const dbReady = dbHealth.configured && dbHealth.connected && dbHealth.migrated;

  const [latestId, recentQueries] = dbReady
    ? await Promise.all([
        requestedReportId
          ? Promise.resolve(requestedReportId)
          : getLatestReportIdForRequester({
              requesterHash: visitor.requesterHash,
            }),
        listCreditQueries({ requesterHash: visitor.requesterHash, limit: 8 }),
      ])
    : [null, []];

  const bundle =
    dbReady && latestId
      ? await getReportDashboardBundle({
          reportId: latestId,
          requesterHash: visitor.requesterHash,
        })
      : null;

  return (
    <AppShell activePath="/dashboard">
      <div className="space-y-6">
        <SetupBanner dbHealth={dbHealth} />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Dashboard de Análisis Crediticio
            </h1>
            <p className="text-xs text-slate-500">
              Centralización multi-fuente sin duplicaciones con cumplimiento Ley N.° 29733
            </p>
          </div>
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 transition-colors self-start sm:self-auto"
          >
            <PlusCircle className="h-4 w-4" />
            Nueva consulta por DNI
          </Link>
        </div>

        {bundle ? (
          <CreditDashboardView
            report={bundle.report}
            evolution={bundle.evolution}
            comparison={bundle.comparison}
          />
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-4">
            <div className="mx-auto h-12 w-12 rounded-2xl bg-slate-100 flex items-center justify-center">
              <FileSearch className="h-6 w-6 text-slate-600" />
            </div>
            <div className="max-w-md mx-auto space-y-1.5">
              <h2 className="text-base font-semibold text-slate-900">
                Aún no hay informes crediticios consolidados
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Ingresa tu DNI de 8 dígitos y autoriza la consulta para revisar tu situación crediticia o analizar tu Reporte de Deudas oficial SBS.
              </p>
            </div>
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 transition-colors"
            >
              Consultar con mi DNI
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        )}

        {recentQueries.length > 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                Consultas recientes
              </h2>
              <Link
                href="/historial"
                className="text-xs font-semibold text-slate-700 hover:text-slate-900 underline"
              >
                Ver historial completo
              </Link>
            </div>
            <div className="divide-y divide-slate-100">
              {recentQueries.map((q) => (
                <div
                  key={q.id}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-slate-800">
                      DNI {q.dniMasked}
                    </span>
                    <span className="text-slate-600">
                      {q.holderFullName ?? "Titular"}
                    </span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                      {q.reportPeriod}
                    </span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                      {q.status}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-slate-500">
                      {formatDateTimePE(q.executedAt)}
                    </span>
                    {q.reportId && (
                      <Link
                        href={`/dashboard?reportId=${q.reportId}`}
                        className="font-semibold text-slate-900 hover:underline"
                      >
                        Abrir informe →
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
