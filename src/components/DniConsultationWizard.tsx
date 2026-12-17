"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Download,
  FileUp,
  Lock,
  SearchCheck,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { directConsultDniAction } from "@/app/actions/credit.actions";
import { getCurrentPeriod } from "@/lib/format";
import {
  LEGAL_CONSENT_TEXT,
  LEGAL_CONSENT_VERSION,
} from "@/schemas/credit.schema";
import type { ProviderMetadata } from "@/types/credit";

interface DniConsultationWizardProps {
  providers: ProviderMetadata[];
}

export function DniConsultationWizard({ providers }: DniConsultationWizardProps) {
  const router = useRouter();
  const [dni, setDni] = useState("");
  const [holderFullName, setHolderFullName] = useState("");
  const [reportPeriod, setReportPeriod] = useState(getCurrentPeriod());
  const [selectedProviders, setSelectedProviders] = useState<string[]>(
    providers.map((p) => p.code)
  );
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [busyMode, setBusyMode] = useState<null | "live" | "ingest">(null);
  const [error, setError] = useState<string | null>(null);

  const dniIsValid = /^\d{8}$/.test(dni) && !/^(\d)\1{7}$/.test(dni);
  const configuredCount = providers.filter((p) => p.configured).length;

  function toggleProvider(code: string) {
    setSelectedProviders((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  }

  async function handleDirectQuery(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusyMode("live");

    try {
      const res = await directConsultDniAction({
        dni,
        holderFullName: holderFullName.trim() || undefined,
        reportPeriod,
        providers: selectedProviders,
        acceptedTerms,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      router.push(`/dashboard?reportId=${res.reportId}`);
    } finally {
      setBusyMode(null);
    }
  }

  async function handleFileIngestion(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFile) return;

    setError(null);
    setBusyMode("ingest");

    try {
      const formData = new FormData();
      formData.append("dni", dni);
      formData.append("holderFullName", holderFullName.trim());
      formData.append("acceptedTerms", String(acceptedTerms));
      formData.append("reportPeriod", reportPeriod);
      formData.append("file", selectedFile);

      const response = await fetch("/api/credit/ingest", {
        method: "POST",
        body: formData,
      });

      const data = (await response.json()) as {
        reportId?: string;
        error?: string;
      };

      if (!response.ok || !data.reportId) {
        setError(data.error ?? "No se pudo procesar el reporte cargado.");
        return;
      }

      router.push(`/dashboard?reportId=${data.reportId}`);
    } catch {
      setError("Error de red al procesar el reporte oficial.");
    } finally {
      setBusyMode(null);
    }
  }

  function downloadJsonTemplate() {
    const template = {
      dni: dniIsValid ? dni : "12345678",
      holderFullName: holderFullName || "APELLIDOS Y NOMBRES DEL TITULAR",
      sbsCode: null,
      sources: [
        {
          sourceType: "SBS_OFFICIAL",
          reportPeriod,
          sourceUpdatedAt: new Date().toISOString(),
          providerScaleLabel: "SBS 0-4 (Res. 11356-2008)",
          availableCreditLines: 0,
          obligations: [
            {
              entityName: "Nombre exacto de la entidad financiera",
              creditType: "Tarjeta de Crédito / Consumo / Hipotecario",
              currency: "PEN",
              originalAmount: null,
              currentBalance: 0,
              overdueAmount: 0,
              monthlyInstallment: null,
              status: "VIGENTE",
              contractedAt: null,
              dueAt: null,
              daysOverdue: 0,
              sbsClassification: "NORMAL",
              providerRatingRaw: "Normal",
              providerScaleRaw: "SBS 0-4",
              paymentHistory: [],
            },
          ],
        },
      ],
    };

    const blob = new Blob([JSON.stringify(template, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `plantilla-reporte-crediticio-${reportPeriod}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 flex items-start gap-3 text-sm text-red-900">
          <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
          <p>{error}</p>
        </div>
      )}

      {/* Tarjeta principal: Consulta directa solo con DNI + autorización */}
      <form
        onSubmit={handleDirectQuery}
        className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs space-y-6"
      >
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-700">
            <ShieldCheck className="h-4 w-4" />
            Sin registro ni contraseña · Solo tu DNI
          </span>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Consulta tu historial crediticio en Perú
          </h1>
          <p className="text-xs sm:text-sm text-slate-600">
            Ingresa tu DNI de 8 dígitos y autoriza la consulta (Ley N.° 29733) para centralizar y analizar tus obligaciones financieras.
          </p>
        </div>

        {/* Input prominente de DNI */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
          <div className="md:col-span-6 space-y-1.5">
            <label
              htmlFor="dni"
              className="block text-xs font-semibold text-slate-700"
            >
              Número de DNI (8 dígitos) *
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
              required
              autoFocus
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-lg font-mono tracking-[0.25em] text-slate-900 focus:border-slate-900 focus:outline-none"
            />
            <p className="text-[11px] text-slate-500">
              {dni.length === 0
                ? "Tu DNI se cifra con AES-256-GCM y nunca se consulta sin tu autorización."
                : dniIsValid
                  ? "Formato de DNI peruano válido."
                  : "Ingresa exactamente 8 dígitos numéricos válidos."}
            </p>
          </div>

          <div className="md:col-span-6 space-y-1.5">
            <label
              htmlFor="holderFullName"
              className="block text-xs font-semibold text-slate-700"
            >
              Nombres y apellidos (opcional)
            </label>
            <input
              id="holderFullName"
              type="text"
              value={holderFullName}
              onChange={(e) => setHolderFullName(e.target.value)}
              placeholder="Opcional — para identificar tu informe"
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            />
            <p className="text-[11px] text-slate-500">
              Si cuentas con integración RENIEC o PDF SBS, se completará automáticamente.
            </p>
          </div>
        </div>

        {/* Consentimiento obligatorio Ley N.° 29733 */}
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
              <Lock className="h-4 w-4 text-slate-600" />
              <span>
                Autorización expresa del titular ({LEGAL_CONSENT_VERSION})
              </span>
            </div>
            <span className="text-[11px] text-slate-500">Obligatorio por ley</span>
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
              Soy el titular del DNI ingresado (o cuento con autorización expresa) y autorizo la consulta conforme a la Ley N.° 29733.
            </span>
          </label>
        </div>

        {/* Opciones avanzadas plegables (periodo y fuentes) */}
        <div className="border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            {showAdvanced ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
            Configuración de fuentes ({configuredCount}/{providers.length} APIs B2B activas) y periodo ({reportPeriod})
          </button>

          {showAdvanced && (
            <div className="mt-4 space-y-4">
              <div className="max-w-xs space-y-1.5">
                <label
                  htmlFor="reportPeriod"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Periodo de referencia (YYYY-MM)
                </label>
                <input
                  id="reportPeriod"
                  type="month"
                  value={reportPeriod}
                  onChange={(e) => setReportPeriod(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {providers.map((provider) => {
                  const checked = selectedProviders.includes(provider.code);
                  return (
                    <label
                      key={provider.code}
                      className={`flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer transition-colors ${
                        checked
                          ? "border-slate-900 bg-slate-50"
                          : "border-slate-200 bg-white hover:bg-slate-50"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleProvider(provider.code)}
                        className="mt-0.5 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900 truncate">
                            {provider.shortName}
                          </span>
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                              provider.configured
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-slate-100 text-slate-600 border-slate-200"
                            }`}
                          >
                            {provider.configured ? "API activa" : "Sin convenio"}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">
                          {provider.legalBasis}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {configuredCount === 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 flex items-start gap-2.5 text-xs text-amber-950">
            <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              <strong>Transparencia de fuentes:</strong> No hay credenciales B2B (Equifax, Sentinel, SBS Finanzas Abiertas) configuradas aún en{" "}
              <code className="font-mono">.env.local</code>, por lo que las APIs reportarán estado{" "}
              <code className="font-mono">NOT_CONFIGURED</code> sin simular datos. Para analizar tu historial real de inmediato, puedes subir abajo tu{" "}
              <strong>PDF oficial descargado desde Servicios SBS en Línea</strong> o un archivo JSON estructurado.
            </span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-3">
          <button
            type="submit"
            disabled={
              !dniIsValid ||
              !acceptedTerms ||
              selectedProviders.length === 0 ||
              busyMode !== null
            }
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-6 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <SearchCheck className="h-4 w-4" />
            {busyMode === "live"
              ? "Consultando fuentes autorizadas..."
              : "Consultar mi historial crediticio"}
          </button>
        </div>
      </form>

      {/* Bloque complementario: Carga directa de Reporte Oficial SBS (PDF) o JSON */}
      <form
        onSubmit={handleFileIngestion}
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-700">
              <FileUp className="h-3.5 w-3.5" />
              Alternativa inmediata con datos 100% reales
            </span>
            <h2 className="text-base font-semibold text-slate-900 mt-0.5">
              Analizar tu Reporte de Deudas oficial SBS (PDF) o reporte JSON
            </h2>
          </div>
          <button
            type="button"
            onClick={downloadJsonTemplate}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900 underline self-start sm:self-auto cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Descargar plantilla JSON
          </button>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed">
          Con tu DNI ingresado y la autorización marcada arriba, adjunta el PDF digital descargado gratuitamente desde{" "}
          <strong>Servicios SBS en Línea</strong> (o un JSON multi-fuente) para consolidar tus deudas, detectar discrepancias y visualizar tu dashboard completo.
        </p>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="flex-1 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3">
            <input
              type="file"
              accept=".pdf,.json,application/pdf,application/json"
              onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
              className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-900 file:px-3 file:py-1.5 file:text-xs font-medium file:text-white hover:file:bg-slate-800 cursor-pointer"
            />
          </div>

          <button
            type="submit"
            disabled={
              !dniIsValid || !acceptedTerms || !selectedFile || busyMode !== null
            }
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <FileUp className="h-4 w-4" />
            {busyMode === "ingest"
              ? "Consolidando reporte..."
              : "Analizar mi reporte"}
          </button>
        </div>
      </form>
    </div>
  );
}
