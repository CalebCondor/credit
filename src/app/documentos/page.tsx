import Link from "next/link";
import { FileUp, Trash2 } from "lucide-react";
import { deleteDocumentAction } from "@/app/actions/credit.actions";
import { AppShell } from "@/components/AppShell";
import { SetupBanner } from "@/components/SetupBanner";
import { checkDatabaseHealth } from "@/lib/db";
import {
  DOCUMENT_SOURCE_META,
  EXTRACTION_METHOD_LABELS,
  formatDatePE,
  formatDateTimePE,
} from "@/lib/format";
import { getVisitorContext } from "@/lib/visitor";
import { listDocumentsForRequester } from "@/repositories/documents.repository";

export const dynamic = "force-dynamic";

export default async function DocumentosPage() {
  const [dbHealth, visitor] = await Promise.all([
    checkDatabaseHealth(),
    getVisitorContext(),
  ]);

  const dbReady = dbHealth.configured && dbHealth.connected && dbHealth.migrated;
  const documents = dbReady
    ? await listDocumentsForRequester(visitor.requesterHash)
    : [];

  return (
    <AppShell activePath="/documentos">
      <div className="space-y-6">
        <SetupBanner dbHealth={dbHealth} />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Documentos Importados ({documents.length})
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Cada archivo conserva su huella SHA-256 (anti-duplicados), método de lectura (PDF / OCR), validación de DNI y fecha de emisión.
            </p>
          </div>
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 self-start sm:self-auto"
          >
            <FileUp className="h-4 w-4" />
            Importar documento
          </Link>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          {documents.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              Aún no hay documentos importados en tu bóveda personal.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-xs divide-y divide-slate-200">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 text-left font-semibold">Archivo y huella</th>
                    <th className="px-4 py-3 text-left font-semibold">Fuente detectada</th>
                    <th className="px-4 py-3 text-left font-semibold">Titular / Validación</th>
                    <th className="px-4 py-3 text-left font-semibold">Periodo / Emisión</th>
                    <th className="px-4 py-3 text-right font-semibold">Obligaciones</th>
                    <th className="px-4 py-3 text-right font-semibold">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {documents.map((doc) => {
                    const sourceMeta = DOCUMENT_SOURCE_META[doc.sourceType];
                    return (
                      <tr key={doc.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">
                            {doc.fileName}
                          </p>
                          <p className="text-[11px] font-mono text-slate-400">
                            SHA-256: {doc.fileSha256.slice(0, 14)}… ·{" "}
                            {EXTRACTION_METHOD_LABELS[doc.extractionMethod]}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${sourceMeta.badgeClass}`}
                          >
                            {sourceMeta.shortLabel}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-mono font-semibold text-slate-800">
                            DNI {doc.dniMasked}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {doc.dniMatchStatus === "MATCHED"
                              ? "DNI validado en documento"
                              : doc.dniMatchStatus === "DECLARED_MANUAL"
                                ? "Declarado manualmente"
                                : "DNI no visible en texto"}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                          <p className="font-mono">{doc.reportPeriod}</p>
                          <p className="text-[11px] text-slate-400">
                            Emisión: {formatDatePE(doc.documentIssuedAt)}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            Subido: {formatDateTimePE(doc.createdAt)}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900">
                          {doc.obligationsCount}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <Link
                              href={`/dashboard?subjectId=${doc.subjectId}`}
                              className="font-semibold text-slate-900 hover:underline"
                            >
                              Ver historial
                            </Link>
                            <form action={deleteDocumentAction}>
                              <input
                                type="hidden"
                                name="documentId"
                                value={doc.id}
                              />
                              <button
                                type="submit"
                                title="Eliminar documento y recalcular consolidación"
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-800 hover:bg-rose-100 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                                Eliminar
                              </button>
                            </form>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
