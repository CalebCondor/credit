"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  FileImage,
  FileText,
  FileUp,
  Lock,
  PenSquare,
  ShieldCheck,
} from "lucide-react";
import { getCurrentPeriod } from "@/lib/format";
import {
  LEGAL_CONSENT_TEXT,
  LEGAL_CONSENT_VERSION,
} from "@/schemas/credit.schema";
import { InteractiveReportBuilder } from "./InteractiveReportBuilder";

interface UploadOutcome {
  fileName: string;
  ok: boolean;
  message: string;
  subjectId?: string;
}

export function PersonalImportWorkspace() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"file" | "text" | "manual">(
    "file"
  );
  const [dni, setDni] = useState("");
  const [holderFullName, setHolderFullName] = useState("");
  const [reportPeriod, setReportPeriod] = useState(getCurrentPeriod());
  const [sourceOverride, setSourceOverride] = useState("AUTO");
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [copiedText, setCopiedText] = useState("");
  const [busyMode, setBusyMode] = useState<null | "files" | "text">(null);
  const [error, setError] = useState<string | null>(null);
  const [outcomes, setOutcomes] = useState<UploadOutcome[]>([]);
  const [lastSubjectId, setLastSubjectId] = useState<string | null>(null);

  const dniIsValid = /^\d{8}$/.test(dni) && !/^(\d)\1{7}$/.test(dni);

  async function handleFilesUpload(e: React.FormEvent) {
    e.preventDefault();
    if (selectedFiles.length === 0) return;

    setError(null);
    setOutcomes([]);
    setBusyMode("files");

    const results: UploadOutcome[] = [];
    let latestSubId: string | null = null;

    try {
      for (const file of selectedFiles) {
        const formData = new FormData();
        formData.append("dni", dni);
        formData.append("holderFullName", holderFullName.trim());
        formData.append("acceptedTerms", String(acceptedTerms));
        formData.append("reportPeriod", reportPeriod);
        formData.append("sourceOverride", sourceOverride);
        formData.append("file", file);

        try {
          const response = await fetch("/api/documents/import", {
            method: "POST",
            body: formData,
          });
          const data = (await response.json()) as {
            subjectId?: string;
            sourceLabel?: string;
            extractionMethod?: string;
            obligationsCount?: number;
            dniMatchStatus?: string;
            error?: string;
          };

          if (!response.ok) {
            results.push({
              fileName: file.name,
              ok: false,
              message: data.error ?? "No se pudo procesar el documento.",
            });
          } else {
            latestSubId = data.subjectId ?? latestSubId;
            results.push({
              fileName: file.name,
              ok: true,
              subjectId: data.subjectId,
              message: `${data.sourceLabel} · ${data.extractionMethod} · ${data.obligationsCount} obligación(es) extraída(s) · DNI: ${data.dniMatchStatus}`,
            });
          }
        } catch {
          results.push({
            fileName: file.name,
            ok: false,
            message: "Error de red procesando el archivo.",
          });
        }
      }

      setOutcomes(results);
      if (latestSubId) {
        setLastSubjectId(latestSubId);
      }

      if (results.length === 1 && results[0].ok && latestSubId) {
        router.push(`/dashboard?subjectId=${latestSubId}`);
      }
    } finally {
      setBusyMode(null);
    }
  }

  async function handleCopiedTextImport(e: React.FormEvent) {
    e.preventDefault();
    if (!copiedText.trim()) return;

    setError(null);
    setBusyMode("text");

    try {
      const response = await fetch("/api/documents/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "COPIED_TEXT",
          dni,
          holderFullName: holderFullName.trim(),
          acceptedTerms,
          reportPeriod,
          sourceOverride,
          text: copiedText,
        }),
      });

      const data = (await response.json()) as {
        subjectId?: string;
        error?: string;
      };

      if (!response.ok || !data.subjectId) {
        setError(data.error ?? "No se pudo procesar el texto pegado.");
        return;
      }

      router.push(`/dashboard?subjectId=${data.subjectId}`);
    } catch {
      setError("Error de red al procesar el texto del reporte.");
    } finally {
      setBusyMode(null);
    }
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 flex items-start gap-3 text-sm text-red-900">
          <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
          <p>{error}</p>
        </div>
      )}

      {/* Identificación del titular + autorización Ley 29733 */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs space-y-6">
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-700">
            <ShieldCheck className="h-4 w-4" />
            Historial Crediticio Personal · Sin APIs B2B ni scraping
          </span>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Consolida tus propios reportes crediticios por DNI
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Importa tu <strong>Reporte de Deudas SBS</strong>, reportes propios de <strong>Equifax/Infocorp</strong>, <strong>Sentinel</strong>, <strong>estados de cuenta bancarios</strong> o cronogramas en <strong>PDF o imagen (OCR)</strong>. El sistema extrae tus obligaciones, evita duplicaciones y centraliza todo en un solo historial.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
          <div className="md:col-span-5 space-y-1.5">
            <label
              htmlFor="dni"
              className="block text-xs font-semibold text-slate-700"
            >
              Tu DNI (8 dígitos) *
            </label>
            <input
              id="dni"
              type="text"
              inputMode="numeric"
              maxLength={8}
              value={dni}
              onChange={(e) =>
                setDni(e.target.value.replace(/\D/g, "").slice(0, 8))
              }
              placeholder="Ej. 45821930"
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-lg font-mono tracking-[0.22em] text-slate-900 focus:border-slate-900 focus:outline-none"
            />
            <p className="text-[11px] text-slate-500">
              {dni.length === 0
                ? "Se valida contra el DNI presente en cada documento importado."
                : dniIsValid
                  ? "Formato de DNI peruano válido."
                  : "Ingresa exactamente 8 dígitos numéricos válidos."}
            </p>
          </div>

          <div className="md:col-span-4 space-y-1.5">
            <label
              htmlFor="holderFullName"
              className="block text-xs font-semibold text-slate-700"
            >
              Tu nombre (opcional)
            </label>
            <input
              id="holderFullName"
              type="text"
              value={holderFullName}
              onChange={(e) => setHolderFullName(e.target.value)}
              placeholder="Opcional"
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div className="md:col-span-3 space-y-1.5">
            <label
              htmlFor="reportPeriod"
              className="block text-xs font-semibold text-slate-700"
            >
              Periodo (si no consta)
            </label>
            <input
              id="reportPeriod"
              type="month"
              value={reportPeriod}
              onChange={(e) => setReportPeriod(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>
        </div>

        {/* Declaración de titularidad Ley N.° 29733 */}
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
              <Lock className="h-4 w-4 text-slate-600" />
              <span>
                Declaración de Titularidad y Autorización ({LEGAL_CONSENT_VERSION})
              </span>
            </div>
            <span className="text-[11px] font-medium text-slate-500">
              Obligatorio
            </span>
          </div>
          <p className="text-xs leading-relaxed text-slate-600">
            {LEGAL_CONSENT_TEXT}
          </p>
          <label className="flex items-start gap-2.5 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-400 text-slate-900 focus:ring-slate-900"
            />
            <span className="text-xs font-semibold text-slate-900">
              Confirmo que soy el titular del DNI ingresado y que los documentos a importar son de mi propiedad (Ley N.° 29733).
            </span>
          </label>
        </div>
      </div>

      {/* Módulo de importación */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="border-b border-slate-200 bg-slate-50/80 p-2 grid grid-cols-1 sm:grid-cols-3 gap-2">
          <TabButton
            active={activeTab === "file"}
            onClick={() => setActiveTab("file")}
            icon={<FileImage className="h-4 w-4" />}
            label="Subir PDF o Imagen (OCR)"
          />
          <TabButton
            active={activeTab === "text"}
            onClick={() => setActiveTab("text")}
            icon={<FileText className="h-4 w-4" />}
            label="Pegar Texto de Reporte"
          />
          <TabButton
            active={activeTab === "manual"}
            onClick={() => setActiveTab("manual")}
            icon={<PenSquare className="h-4 w-4" />}
            label="Registro Manual"
          />
        </div>

        <div className="p-6">
          {activeTab === "file" && (
            <form onSubmit={handleFilesUpload} className="space-y-5">
              <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 space-y-2 text-xs text-blue-950">
                <p className="font-semibold">
                  Canales legales donde el titular obtiene sus propios reportes
                </p>
                <div className="flex flex-wrap gap-2">
                  <a
                    href="https://servicios.sbs.gob.pe/reportedeudas"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-white border border-blue-200 px-3 py-1.5 font-semibold text-blue-900 hover:bg-blue-100"
                  >
                    Reporte de Deudas SBS (Gratis)
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  <a
                    href="https://www.misentinel.com.pe"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-white border border-blue-200 px-3 py-1.5 font-semibold text-blue-900 hover:bg-blue-100"
                  >
                    Mi Sentinel
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  <a
                    href="https://www.equifax.pe"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-white border border-blue-200 px-3 py-1.5 font-semibold text-blue-900 hover:bg-blue-100"
                  >
                    Equifax / Infocorp
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="space-y-1.5">
                  <span className="block text-xs font-semibold text-slate-700">
                    Tipo de reporte (detección automática disponible)
                  </span>
                  <select
                    value={sourceOverride}
                    onChange={(e) => setSourceOverride(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs text-slate-900"
                  >
                    <option value="AUTO">Detectar proveedor automáticamente</option>
                    <option value="SBS">Reporte de Deudas SBS</option>
                    <option value="EQUIFAX_INFOCORP">Equifax / Infocorp</option>
                    <option value="SENTINEL">Sentinel</option>
                    <option value="BANK_STATEMENT">Estado de Cuenta Bancario</option>
                    <option value="LOAN_CARD_REPORT">Reporte de Préstamo / Tarjeta</option>
                    <option value="OTHER_FINANCIAL">Otro Documento Financiero</option>
                  </select>
                </label>

                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-slate-700">
                    Archivos PDF o Imágenes (PNG, JPG, WEBP) *
                  </span>
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3.5 py-2">
                    <input
                      type="file"
                      multiple
                      accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
                      onChange={(e) =>
                        setSelectedFiles(Array.from(e.target.files ?? []))
                      }
                      className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-900 file:px-3 py-1 file:text-xs font-medium file:text-white hover:file:bg-slate-800 cursor-pointer"
                    />
                  </div>
                </div>
              </div>

              {selectedFiles.length > 0 && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700 space-y-1">
                  <p className="font-semibold">
                    {selectedFiles.length} archivo(s) listo(s) para importar:
                  </p>
                  <ul className="list-disc list-inside text-[11px] text-slate-600">
                    {selectedFiles.map((f) => (
                      <li key={f.name}>
                        {f.name} ({(f.size / 1024).toFixed(1)} KB)
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={
                    !dniIsValid ||
                    !acceptedTerms ||
                    selectedFiles.length === 0 ||
                    busyMode !== null
                  }
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-6 py-3 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <FileUp className="h-4 w-4" />
                  {busyMode === "files"
                    ? "Extrayendo texto / OCR y consolidando..."
                    : "Importar y consolidar documentos"}
                </button>
              </div>

              {outcomes.length > 0 && (
                <div className="space-y-2 border-t border-slate-100 pt-4">
                  {outcomes.map((o) => (
                    <div
                      key={o.fileName}
                      className={`rounded-xl border p-3 text-xs flex items-start gap-2.5 ${
                        o.ok
                          ? "border-emerald-200 bg-emerald-50 text-emerald-950"
                          : "border-rose-200 bg-rose-50 text-rose-950"
                      }`}
                    >
                      {o.ok ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <p className="font-semibold">{o.fileName}</p>
                        <p className="opacity-90">{o.message}</p>
                      </div>
                    </div>
                  ))}
                  {lastSubjectId && (
                    <div className="pt-2 flex justify-end">
                      <Link
                        href={`/dashboard?subjectId=${lastSubjectId}`}
                        className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        Ver mi historial consolidado
                        <ArrowRight className="h-4 w-4" />
                      </Link>
                    </div>
                  )}
                </div>
              )}
            </form>
          )}

          {activeTab === "text" && (
            <form onSubmit={handleCopiedTextImport} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Pegar contenido copiado de tu reporte
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Útil si abres tu reporte SBS, Equifax, Sentinel o banca por internet en pantalla y copias la tabla de deudas.
                  </p>
                </div>
                <label className="space-y-1">
                  <span className="block text-[11px] font-semibold text-slate-600">
                    Proveedor del reporte
                  </span>
                  <select
                    value={sourceOverride}
                    onChange={(e) => setSourceOverride(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                  >
                    <option value="AUTO">Detectar automáticamente</option>
                    <option value="SBS">Reporte de Deudas SBS</option>
                    <option value="EQUIFAX_INFOCORP">Equifax / Infocorp</option>
                    <option value="SENTINEL">Sentinel</option>
                    <option value="BANK_STATEMENT">Estado de Cuenta Bancario</option>
                    <option value="LOAN_CARD_REPORT">Préstamo / Tarjeta</option>
                    <option value="OTHER_FINANCIAL">Otro Documento</option>
                  </select>
                </label>
              </div>

              <textarea
                rows={6}
                value={copiedText}
                onChange={(e) => setCopiedText(e.target.value)}
                placeholder="Pega aquí el texto de tu Reporte SBS, Infocorp, Sentinel o estado de cuenta bancario..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-mono text-slate-900 focus:border-slate-900 focus:outline-none"
              />

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={
                    !dniIsValid ||
                    !acceptedTerms ||
                    copiedText.trim().length < 15 ||
                    busyMode !== null
                  }
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                >
                  {busyMode === "text"
                    ? "Procesando y consolidando..."
                    : "Consolidar texto pegado"}
                </button>
              </div>
            </form>
          )}

          {activeTab === "manual" && (
            <InteractiveReportBuilder
              dni={dni}
              dniIsValid={dniIsValid}
              holderFullName={holderFullName}
              reportPeriod={reportPeriod}
              acceptedTerms={acceptedTerms}
              onError={setError}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function TabButton({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
        active
          ? "bg-slate-900 text-white shadow-xs"
          : "text-slate-600 hover:bg-white hover:text-slate-900"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}
