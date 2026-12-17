import Link from "next/link";
import { ArrowRight, FileSearch, FileUp } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { CreditDashboardView } from "@/components/CreditDashboardView";
import { SetupBanner } from "@/components/SetupBanner";
import { checkDatabaseHealth } from "@/lib/db";
import { getVisitorContext } from "@/lib/visitor";
import { getPersonalDashboardData } from "@/services/personal-credit.service";

export const dynamic = "force-dynamic";

export default async function DashboardPage(props: {
  searchParams: Promise<{ subjectId?: string }>;
}) {
  const [{ subjectId }, dbHealth, visitor] = await Promise.all([
    props.searchParams,
    checkDatabaseHealth(),
    getVisitorContext(),
  ]);

  const dbReady = dbHealth.configured && dbHealth.connected && dbHealth.migrated;
  const { bundle, subjects } = dbReady
    ? await getPersonalDashboardData({
        requesterHash: visitor.requesterHash,
        subjectId,
      })
    : { bundle: null, subjects: [] };

  return (
    <AppShell activePath="/dashboard">
      <div className="space-y-6">
        <SetupBanner dbHealth={dbHealth} />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Mi Historial Crediticio Consolidado
            </h1>
            <p className="text-xs text-slate-500">
              Consolidación personal desde tus propios documentos importados, sin doble conteo ni estimaciones.
            </p>
          </div>
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 transition-colors self-start sm:self-auto"
          >
            <FileUp className="h-4 w-4" />
            Importar otro documento
          </Link>
        </div>

        {subjects.length > 1 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500">
              DNI consultado:
            </span>
            {subjects.map((sub) => {
              const active = bundle?.subjectId === sub.subjectId;
              return (
                <Link
                  key={sub.subjectId}
                  href={`/dashboard?subjectId=${sub.subjectId}`}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-mono font-semibold transition-colors ${
                    active
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  DNI {sub.dniMasked} ({sub.documentsCount} doc.)
                </Link>
              );
            })}
          </div>
        )}

        {bundle ? (
          <CreditDashboardView bundle={bundle} />
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-4">
            <div className="mx-auto h-12 w-12 rounded-2xl bg-slate-100 flex items-center justify-center">
              <FileSearch className="h-6 w-6 text-slate-600" />
            </div>
            <div className="max-w-md mx-auto space-y-1.5">
              <h2 className="text-base font-semibold text-slate-900">
                Todavía no has importado documentos crediticios
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Sube tu Reporte de Deudas SBS (PDF), capturas o imágenes (OCR), reportes de Equifax/Sentinel o estados de cuenta bancarios para consolidar tu historial.
              </p>
            </div>
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 transition-colors"
            >
              Importar mi primer documento
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        )}
      </div>
    </AppShell>
  );
}
