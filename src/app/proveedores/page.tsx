import { CheckCircle2, KeyRound, ShieldAlert } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DATA_ORIGIN_META } from "@/lib/format";
import { listProviderStatuses } from "@/services/providers/registry";

export const dynamic = "force-dynamic";

export default async function ProveedoresPage() {
  const providers = listProviderStatuses();

  return (
    <AppShell activePath="/proveedores">
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Fuentes de Información Crediticia y Adaptadores B2B (Perú)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Ninguna integración se simula ni utiliza scraping. Cada adaptador se activa automáticamente al configurar sus credenciales autorizadas en el servidor.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {providers.map((provider) => {
            const origin = DATA_ORIGIN_META[provider.dataOrigin];
            return (
              <div
                key={provider.code}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      {provider.name}
                    </h2>
                    <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                      {provider.code}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                        provider.configured
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                          : "bg-amber-50 text-amber-800 border-amber-200"
                      }`}
                    >
                      {provider.configured ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : (
                        <ShieldAlert className="h-3 w-3" />
                      )}
                      {provider.configured ? "Configurado" : "Pendiente convenio"}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${origin.badgeClass}`}
                    >
                      {origin.label}
                    </span>
                  </div>
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">
                  {provider.notes}
                </p>

                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1.5 text-[11px]">
                  <p className="text-slate-700">
                    <strong>Mecanismo de acceso:</strong> {provider.accessModel}
                  </p>
                  <p className="text-slate-700">
                    <strong>Base legal:</strong> {provider.legalBasis}
                  </p>
                  <div className="pt-1 flex flex-wrap items-center gap-1.5">
                    <KeyRound className="h-3.5 w-3.5 text-slate-500" />
                    {provider.requiredEnvVars.map((envVar) => (
                      <code
                        key={envVar}
                        className="rounded bg-white border border-slate-200 px-1.5 py-0.5 font-mono text-[10px] text-slate-800"
                      >
                        {envVar}
                      </code>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </AppShell>
  );
}
