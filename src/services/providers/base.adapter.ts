import "server-only";
import type {
  ObligationStatus,
  ProviderCode,
  ProviderMetadata,
  ProviderSnapshotResult,
  SbsClassification,
} from "@/types/credit";

export interface ProviderFetchContext {
  dni: string;
  consentId: string;
  reportPeriod: string;
}

export interface CreditProviderAdapter {
  readonly code: ProviderCode;
  getMetadata(): ProviderMetadata;
  isConfigured(): boolean;
  fetchByDni(ctx: ProviderFetchContext): Promise<ProviderSnapshotResult>;
}

export function normalizeSbsClassification(
  raw: string | number | null | undefined
): SbsClassification {
  if (raw === null || raw === undefined) return "SIN_CALIFICACION";
  const text = String(raw)
    .trim()
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (text === "0" || text === "NOR" || text.includes("NORMAL")) {
    return "NORMAL";
  }
  if (
    text === "1" ||
    text === "CPP" ||
    text.includes("PROBLEMA") ||
    text.includes("POTENCIAL")
  ) {
    return "CPP";
  }
  if (text === "2" || text === "DEF" || text.includes("DEFICIENTE")) {
    return "DEFICIENTE";
  }
  if (text === "3" || text === "DUD" || text.includes("DUDOSO")) {
    return "DUDOSO";
  }
  if (text === "4" || text === "PER" || text.includes("PERDIDA")) {
    return "PERDIDA";
  }
  return "SIN_CALIFICACION";
}

export function normalizeObligationStatus(
  raw: string | null | undefined,
  daysOverdue = 0
): ObligationStatus {
  const text = String(raw ?? "")
    .trim()
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (text.includes("CANCEL") || text.includes("PAGAD") || text.includes("CERRAD")) {
    return "CANCELADO";
  }
  if (text.includes("CASTIG")) return "CASTIGADO";
  if (text.includes("JUDICIAL") || text.includes("COBRANZA")) return "JUDICIAL";
  if (text.includes("REFINANC") || text.includes("REESTRUCT")) return "REFINANCIADO";
  if (text.includes("VENCID") || text.includes("MORA") || daysOverdue > 8) {
    return "VENCIDO";
  }
  return "VIGENTE";
}

export async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 12_000
): Promise<{ ok: boolean; status: number; data: unknown }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      ...init,
      signal: controller.signal,
      cache: "no-store",
    });
    const text = await response.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { rawText: text.slice(0, 500) };
    }
    return { ok: response.ok, status: response.status, data };
  } finally {
    clearTimeout(timer);
  }
}

export function buildUnconfiguredSnapshot(
  metadata: ProviderMetadata,
  reportPeriod: string
): ProviderSnapshotResult {
  return {
    providerCode: metadata.code,
    providerName: metadata.name,
    dataOrigin: metadata.dataOrigin,
    status: "NOT_CONFIGURED",
    reportPeriod,
    sourceUpdatedAt: null,
    providerScaleLabel: null,
    providerScoreRaw: null,
    providerRatingRaw: null,
    availableCreditLines: 0,
    obligations: [],
    rawPayload: null,
    errorMessage: `Integración no configurada. Requiere ${metadata.accessModel} y variables: ${metadata.requiredEnvVars.join(", ")}.`,
  };
}
