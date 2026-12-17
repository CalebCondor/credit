import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { SetupBanner } from "@/components/SetupBanner";
import { checkDatabaseHealth } from "@/lib/db";
import { formatDateTimePE } from "@/lib/format";
import { getVisitorContext } from "@/lib/visitor";
import { listCreditQueries } from "@/repositories/credit-reports.repository";

export const dynamic = "force-dynamic";

export default async function HistorialPage() {
  const [dbHealth, visitor] = await Promise.all([
    checkDatabaseHealth(),
    getVisitorContext(),
  ]);

  const dbReady = dbHealth.configured && dbHealth.connected && dbHealth.migrated;
  const queries = dbReady
    ? await listCreditQueries({ requesterHash: visitor.requesterHash, limit: 50 })
    : [];

  return (
    <AppShell activePath="/historial">
      <div className="space-y-6">
        <SetupBanner dbHealth={dbHealth} />

        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Historial de Consultas Crediticias
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Registro trazable de cada consulta ejecutada con tu DNI, modo de obtención y fuentes participantes.
            </p>
          </div>
          <Link
            href="/"
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors"
          >
            Nueva consulta
          </Link>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          {queries.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No se han ejecutado consultas todavía.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-xs divide-y divide-slate-200">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 text-left font-semibold">Fecha</th>
                    <th className="px-4 py-3 text-left font-semibold">Titular / DNI</th>
                    <th className="px-4 py-3 text-left font-semibold">Periodo</th>
                    <th className="px-4 py-3 text-left font-semibold">Modo</th>
                    <th className="px-4 py-3 text-left font-semibold">Estado</th>
                    <th className="px-4 py-3 text-left font-semibold">Fuentes</th>
                    <th className="px-4 py-3 text-right font-semibold">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {queries.map((q) => (
                    <tr key={q.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                        {formatDateTimePE(q.executedAt)}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">
                          {q.holderFullName ?? "Titular"}
                        </p>
                        <p className="font-mono text-slate-500">
                          DNI {q.dniMasked}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-700">
                        {q.reportPeriod}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{q.queryMode}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 font-semibold border ${
                            q.status === "COMPLETED"
                              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                              : q.status === "NO_CONFIGURED_PROVIDERS"
                                ? "bg-amber-50 text-amber-800 border-amber-200"
                                : "bg-slate-100 text-slate-700 border-slate-200"
                          }`}
                        >
                          {q.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-600 max-w-xs">
                        {q.providersRequested.join(", ")}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {q.reportId ? (
                          <Link
                            href={`/dashboard?reportId=${q.reportId}`}
                            className="font-semibold text-slate-900 hover:underline"
                          >
                            Ver informe →
                          </Link>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
