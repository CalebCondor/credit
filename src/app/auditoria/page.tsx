import { revokeConsentAction } from "@/app/actions/credit.actions";
import { AppShell } from "@/components/AppShell";
import { SetupBanner } from "@/components/SetupBanner";
import { checkDatabaseHealth } from "@/lib/db";
import { formatDateTimePE } from "@/lib/format";
import { getVisitorContext } from "@/lib/visitor";
import { listAuditLogs } from "@/repositories/audit.repository";
import { listConsentsForRequester } from "@/repositories/subjects-consents.repository";

export const dynamic = "force-dynamic";

export default async function AuditoriaPage() {
  const [dbHealth, visitor] = await Promise.all([
    checkDatabaseHealth(),
    getVisitorContext(),
  ]);

  const dbReady = dbHealth.configured && dbHealth.connected && dbHealth.migrated;

  const [consents, auditLogs] = dbReady
    ? await Promise.all([
        listConsentsForRequester(visitor.requesterHash),
        listAuditLogs({ requesterHash: visitor.requesterHash, limit: 60 }),
      ])
    : [[], []];

  return (
    <AppShell activePath="/auditoria">
      <div className="space-y-8">
        <SetupBanner dbHealth={dbHealth} />

        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Cumplimiento Ley N.° 29733 y Registro de Auditoría
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Gestión de tus consentimientos expresos, revocación ARCO y bitácora inmutable de accesos.
          </p>
        </div>

        <section className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="p-5 border-b border-slate-100">
            <h2 className="text-sm font-semibold text-slate-900">
              Autorizaciones Registradas ({consents.length})
            </h2>
            <p className="text-xs text-slate-500">
              Cada consentimiento almacena hash del texto legal, vigencia temporal y revocación auditable.
            </p>
          </div>

          {consents.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No hay consentimientos registrados todavía.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-xs divide-y divide-slate-200">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 text-left font-semibold">Titular / DNI</th>
                    <th className="px-4 py-3 text-left font-semibold">Finalidad y alcance</th>
                    <th className="px-4 py-3 text-left font-semibold">Otorgado / Expira</th>
                    <th className="px-4 py-3 text-left font-semibold">Estado</th>
                    <th className="px-4 py-3 text-right font-semibold">Derechos ARCO</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {consents.map((c) => {
                    const isActive = !c.revokedAt && !c.isExpired;
                    return (
                      <tr key={c.id}>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">
                            {c.holderFullName}
                          </p>
                          <p className="font-mono text-slate-500">
                            DNI {c.dniMasked}
                          </p>
                        </td>
                        <td className="px-4 py-3 max-w-xs">
                          <p className="text-slate-800">{c.purpose}</p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {c.scope.join(", ")}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                          <p>{formatDateTimePE(c.grantedAt)}</p>
                          <p className="text-[11px] text-slate-400">
                            Vence: {formatDateTimePE(c.expiresAt)}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-full border px-2.5 py-0.5 font-semibold ${
                              isActive
                                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                : c.revokedAt
                                  ? "bg-rose-50 text-rose-800 border-rose-200"
                                  : "bg-slate-100 text-slate-600 border-slate-200"
                            }`}
                          >
                            {isActive
                              ? "Vigente"
                              : c.revokedAt
                                ? "Revocado"
                                : "Expirado"}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {isActive ? (
                            <form action={revokeConsentAction}>
                              <input type="hidden" name="consentId" value={c.id} />
                              <input
                                type="hidden"
                                name="reason"
                                value="Revocación de consentimiento solicitada (Derechos ARCO – Ley 29733)"
                              />
                              <button
                                type="submit"
                                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1 text-[11px] font-semibold text-rose-800 hover:bg-rose-100 transition-colors cursor-pointer"
                              >
                                Revocar consentimiento
                              </button>
                            </form>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="p-5 border-b border-slate-100">
            <h2 className="text-sm font-semibold text-slate-900">
              Bitácora de Auditoría ({auditLogs.length} eventos recientes)
            </h2>
            <p className="text-xs text-slate-500">
              Registra consultas, consentimientos, límites anti-barrido de DNIs y revocaciones.
            </p>
          </div>

          {auditLogs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Sin eventos de auditoría registrados.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-xs divide-y divide-slate-200">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 text-left font-semibold">Fecha</th>
                    <th className="px-4 py-3 text-left font-semibold">Acción</th>
                    <th className="px-4 py-3 text-left font-semibold">Titular</th>
                    <th className="px-4 py-3 text-left font-semibold">Resultado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">
                        {formatDateTimePE(log.createdAt)}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-900">
                        {log.action}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-600">
                        {log.dniMasked ? `DNI ${log.dniMasked}` : "—"}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            log.outcome === "SUCCESS"
                              ? "bg-emerald-50 text-emerald-800"
                              : log.outcome === "RATE_LIMITED"
                                ? "bg-amber-50 text-amber-800"
                                : "bg-rose-50 text-rose-800"
                          }`}
                        >
                          {log.outcome}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
