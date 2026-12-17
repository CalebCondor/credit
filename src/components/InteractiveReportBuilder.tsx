"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Send, Trash2 } from "lucide-react";
import type {
  DocumentSourceType,
  ObligationStatus,
  SbsClassification,
} from "@/types/credit";

interface ManualObligationDraft {
  id: string;
  entityName: string;
  creditType: string;
  currency: "PEN" | "USD";
  originalAmount: string;
  currentBalance: string;
  overdueAmount: string;
  monthlyInstallment: string;
  status: ObligationStatus;
  daysOverdue: string;
  sbsClassification: SbsClassification;
  accountReference: string;
}

const PERUVIAN_ENTITIES = [
  "Banco de Crédito del Perú (BCP)",
  "BBVA Perú",
  "Interbank",
  "Scotiabank Perú",
  "Mibanco",
  "Banco Pichincha",
  "BanBif",
  "Banco Falabella Perú",
  "Banco Ripley Perú",
  "CrediScotia Financiera",
  "Financiera Oh!",
  "Caja Arequipa",
  "Caja Piura",
  "Caja Huancayo",
  "Caja Cusco",
];

function createEmptyDraft(index: number): ManualObligationDraft {
  return {
    id: `draft-${Date.now()}-${index}`,
    entityName: "",
    creditType: "Tarjeta de Crédito",
    currency: "PEN",
    originalAmount: "",
    currentBalance: "",
    overdueAmount: "",
    monthlyInstallment: "",
    status: "NO_DETERMINADO",
    daysOverdue: "",
    sbsClassification: "SIN_CALIFICACION",
    accountReference: "",
  };
}

interface InteractiveReportBuilderProps {
  dni: string;
  dniIsValid: boolean;
  holderFullName: string;
  reportPeriod: string;
  acceptedTerms: boolean;
  onError: (message: string | null) => void;
}

export function InteractiveReportBuilder({
  dni,
  dniIsValid,
  holderFullName,
  reportPeriod,
  acceptedTerms,
  onError,
}: InteractiveReportBuilderProps) {
  const router = useRouter();
  const [sourceType, setSourceType] = useState<DocumentSourceType>("SBS");
  const [documentIssuedAt, setDocumentIssuedAt] = useState("");
  const [providerScoreRaw, setProviderScoreRaw] = useState("");
  const [providerRatingRaw, setProviderRatingRaw] = useState("");
  const [availableCreditLines, setAvailableCreditLines] = useState("");
  const [rows, setRows] = useState<ManualObligationDraft[]>([
    createEmptyDraft(1),
  ]);
  const [submitting, setSubmitting] = useState(false);

  function updateRow(id: string, patch: Partial<ManualObligationDraft>) {
    setRows((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  }

  function addRow() {
    setRows((prev) => [...prev, createEmptyDraft(prev.length + 1)]);
  }

  function removeRow(id: string) {
    setRows((prev) =>
      prev.length > 1 ? prev.filter((r) => r.id !== id) : prev
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onError(null);

    if (!dniIsValid || !acceptedTerms) {
      onError(
        "Ingresa tu DNI válido de 8 dígitos y marca la autorización del titular arriba."
      );
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/documents/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "MANUAL_FORM",
          dni,
          holderFullName: holderFullName.trim(),
          acceptedTerms: true,
          sourceType,
          reportPeriod,
          documentIssuedAt: documentIssuedAt || null,
          providerScoreRaw: providerScoreRaw.trim() || null,
          providerRatingRaw: providerRatingRaw.trim() || null,
          availableCreditLines: availableCreditLines
            ? Number.parseFloat(availableCreditLines)
            : null,
          obligations: rows.map((r) => ({
            entityName: r.entityName.trim(),
            creditType: r.creditType.trim(),
            currency: r.currency,
            originalAmount: r.originalAmount
              ? Number.parseFloat(r.originalAmount)
              : null,
            currentBalance: Math.max(
              0,
              Number.parseFloat(r.currentBalance) || 0
            ),
            overdueAmount: r.overdueAmount
              ? Math.max(0, Number.parseFloat(r.overdueAmount) || 0)
              : null,
            monthlyInstallment: r.monthlyInstallment
              ? Math.max(0, Number.parseFloat(r.monthlyInstallment) || 0)
              : null,
            status: r.status,
            daysOverdue: r.daysOverdue
              ? Math.max(0, Number.parseInt(r.daysOverdue, 10) || 0)
              : null,
            sbsClassification: r.sbsClassification,
            providerRatingRaw:
              r.sbsClassification !== "SIN_CALIFICACION"
                ? r.sbsClassification
                : null,
            accountReference: r.accountReference.trim() || null,
          })),
        }),
      });

      const data = (await response.json()) as {
        subjectId?: string;
        error?: string;
      };

      if (!response.ok || !data.subjectId) {
        onError(data.error ?? "No se pudo guardar el documento registrado.");
        return;
      }

      router.push(`/dashboard?subjectId=${data.subjectId}`);
    } catch {
      onError("Error de red al guardar el registro.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="space-y-1">
        <h3 className="text-sm font-semibold text-slate-900">
          Incorporar obligaciones desde un documento financiero físico o bancario
        </h3>
        <p className="text-xs text-slate-500">
          Deja en blanco cualquier campo que tu documento no indique (el sistema conserva &ldquo;No determinado&rdquo; / &ldquo;No informado&rdquo; sin inventar datos).
        </p>
      </div>

      {/* Metadatos del documento fuente */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <label className="space-y-1">
          <span className="block text-[11px] font-semibold text-slate-600">
            Fuente del documento *
          </span>
          <select
            value={sourceType}
            onChange={(e) =>
              setSourceType(e.target.value as DocumentSourceType)
            }
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
          >
            <option value="SBS">Reporte de Deudas SBS</option>
            <option value="EQUIFAX_INFOCORP">Equifax / Infocorp</option>
            <option value="SENTINEL">Sentinel</option>
            <option value="BANK_STATEMENT">Estado de Cuenta Bancario</option>
            <option value="LOAN_CARD_REPORT">Préstamo / Tarjeta</option>
            <option value="OTHER_FINANCIAL">Otro Documento Financiero</option>
          </select>
        </label>

        <label className="space-y-1">
          <span className="block text-[11px] font-semibold text-slate-600">
            Fecha de emisión (opcional)
          </span>
          <input
            type="date"
            value={documentIssuedAt}
            onChange={(e) => setDocumentIssuedAt(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
          />
        </label>

        <label className="space-y-1">
          <span className="block text-[11px] font-semibold text-slate-600">
            Score del reporte (opcional)
          </span>
          <input
            type="text"
            value={providerScoreRaw}
            onChange={(e) => setProviderScoreRaw(e.target.value)}
            placeholder="Ej. 740"
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
          />
        </label>

        <label className="space-y-1">
          <span className="block text-[11px] font-semibold text-slate-600">
            Calificación global (opcional)
          </span>
          <input
            type="text"
            value={providerRatingRaw}
            onChange={(e) => setProviderRatingRaw(e.target.value)}
            placeholder="Ej. Normal / Verde"
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
          />
        </label>

        <label className="space-y-1">
          <span className="block text-[11px] font-semibold text-slate-600">
            Líneas no usadas S/ (opc.)
          </span>
          <input
            type="number"
            step="0.01"
            min="0"
            value={availableCreditLines}
            onChange={(e) => setAvailableCreditLines(e.target.value)}
            placeholder="Opcional"
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 tabular-nums"
          />
        </label>
      </div>

      <datalist id="peruvian-entities-list">
        {PERUVIAN_ENTITIES.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>

      <div className="space-y-3">
        {rows.map((row, idx) => (
          <div
            key={row.id}
            className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">
                Obligación #{idx + 1}
              </span>
              {rows.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeRow(row.id)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-700 hover:underline cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Quitar
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="space-y-1">
                <span className="block text-[11px] font-semibold text-slate-600">
                  Entidad financiera *
                </span>
                <input
                  list="peruvian-entities-list"
                  value={row.entityName}
                  onChange={(e) =>
                    updateRow(row.id, { entityName: e.target.value })
                  }
                  placeholder="Ej. BCP, Interbank, BBVA"
                  required
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                />
              </label>

              <label className="space-y-1">
                <span className="block text-[11px] font-semibold text-slate-600">
                  Tipo de crédito *
                </span>
                <input
                  type="text"
                  value={row.creditType}
                  onChange={(e) =>
                    updateRow(row.id, { creditType: e.target.value })
                  }
                  required
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                />
              </label>

              <label className="space-y-1">
                <span className="block text-[11px] font-semibold text-slate-600">
                  Saldo pendiente *
                </span>
                <div className="flex gap-1.5">
                  <select
                    value={row.currency}
                    onChange={(e) =>
                      updateRow(row.id, {
                        currency: e.target.value as "PEN" | "USD",
                      })
                    }
                    className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs"
                  >
                    <option value="PEN">PEN</option>
                    <option value="USD">USD</option>
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={row.currentBalance}
                    onChange={(e) =>
                      updateRow(row.id, { currentBalance: e.target.value })
                    }
                    placeholder="0.00"
                    required
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs tabular-nums"
                  />
                </div>
              </label>

              <label className="space-y-1">
                <span className="block text-[11px] font-semibold text-slate-600">
                  Estado (solo si consta en doc.)
                </span>
                <select
                  value={row.status}
                  onChange={(e) =>
                    updateRow(row.id, {
                      status: e.target.value as ObligationStatus,
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                >
                  <option value="NO_DETERMINADO">No determinado</option>
                  <option value="VIGENTE">Vigente</option>
                  <option value="VENCIDO">Vencido</option>
                  <option value="REFINANCIADO">Refinanciado</option>
                  <option value="JUDICIAL">Cobranza Judicial</option>
                  <option value="CASTIGADO">Castigado</option>
                  <option value="CANCELADO">Cancelado</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="block text-[11px] font-semibold text-slate-600">
                  Calificación SBS (opcional)
                </span>
                <select
                  value={row.sbsClassification}
                  onChange={(e) =>
                    updateRow(row.id, {
                      sbsClassification: e.target.value as SbsClassification,
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                >
                  <option value="SIN_CALIFICACION">No informada</option>
                  <option value="NORMAL">0 · Normal</option>
                  <option value="CPP">1 · CPP</option>
                  <option value="DEFICIENTE">2 · Deficiente</option>
                  <option value="DUDOSO">3 · Dudoso</option>
                  <option value="PERDIDA">4 · Pérdida</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="block text-[11px] font-semibold text-slate-600">
                  Monto vencido (opcional)
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={row.overdueAmount}
                  onChange={(e) =>
                    updateRow(row.id, { overdueAmount: e.target.value })
                  }
                  placeholder="No informado"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs tabular-nums"
                />
              </label>

              <label className="space-y-1">
                <span className="block text-[11px] font-semibold text-slate-600">
                  Cuota mensual (opcional)
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={row.monthlyInstallment}
                  onChange={(e) =>
                    updateRow(row.id, { monthlyInstallment: e.target.value })
                  }
                  placeholder="No informada"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs tabular-nums"
                />
              </label>

              <label className="space-y-1">
                <span className="block text-[11px] font-semibold text-slate-600">
                  Días de atraso (opcional)
                </span>
                <input
                  type="number"
                  min="0"
                  max="3650"
                  value={row.daysOverdue}
                  onChange={(e) =>
                    updateRow(row.id, { daysOverdue: e.target.value })
                  }
                  placeholder="No informado"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs tabular-nums"
                />
              </label>
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <button
          type="button"
          onClick={addRow}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          Agregar otra obligación
        </button>

        <button
          type="submit"
          disabled={!dniIsValid || !acceptedTerms || submitting}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
        >
          <Send className="h-3.5 w-3.5" />
          {submitting
            ? "Guardando y consolidando..."
            : "Incorporar y consolidar historial"}
        </button>
      </div>
    </form>
  );
}
