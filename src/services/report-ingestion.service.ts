import "server-only";
import { extractText } from "unpdf";
import {
  structuredIngestionPayloadSchema,
  type StructuredIngestionPayload,
} from "@/schemas/credit.schema";
import type {
  DataOrigin,
  ProviderCode,
  ProviderObligationInput,
  ProviderSnapshotResult,
} from "@/types/credit";
import {
  normalizeObligationStatus,
  normalizeSbsClassification,
} from "./providers/base.adapter";

const SPANISH_MONTHS: Record<string, string> = {
  ENERO: "01",
  FEBRERO: "02",
  MARZO: "03",
  ABRIL: "04",
  MAYO: "05",
  JUNIO: "06",
  JULIO: "07",
  AGOSTO: "08",
  SETIEMBRE: "09",
  SEPTIEMBRE: "09",
  OCTUBRE: "10",
  NOVIEMBRE: "11",
  DICIEMBRE: "12",
};

function parseAmount(raw: string): number {
  const cleaned = raw.replace(/[S/,\s]/gi, "").trim();
  const num = Number.parseFloat(cleaned);
  return Number.isFinite(num) ? num : 0;
}

function extractReportPeriodFromText(text: string, fallbackPeriod: string): string {
  const isoMatch = text.match(/\b(20\d{2})[-/](0[1-9]|1[0-2])\b/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}`;

  const monthWordMatch = text.match(
    /\b(ENERO|FEBRERO|MARZO|ABRIL|MAYO|JUNIO|JULIO|AGOSTO|SETIEMBRE|SEPTIEMBRE|OCTUBRE|NOVIEMBRE|DICIEMBRE)\s+(?:DE\s+)?(20\d{2})\b/i
  );
  if (monthWordMatch) {
    const month = SPANISH_MONTHS[monthWordMatch[1].toUpperCase()];
    if (month) return `${monthWordMatch[2]}-${month}`;
  }

  return fallbackPeriod;
}

/**
 * Extrae datos reales de un PDF oficial del Reporte de Deudas emitido por
 * Servicios SBS en Línea (Perú). Si el documento no contiene texto legible o no
 * corresponde al DNI consultado, falla explícitamente sin inventar registros.
 */
export async function parseOfficialSbsPdfBuffer(params: {
  buffer: Uint8Array;
  expectedDni: string;
  fallbackPeriod: string;
}): Promise<{
  snapshot: ProviderSnapshotResult;
  extractedDniMatch: boolean;
}> {
  const { text: rawTextPages } = await extractText(params.buffer, {
    mergePages: true,
  });

  const fullText = Array.isArray(rawTextPages)
    ? rawTextPages.join("\n")
    : String(rawTextPages ?? "");

  if (fullText.trim().length < 40) {
    throw new Error(
      "El PDF cargado no contiene texto digital extraíble (podría ser una imagen escaneada). Descarga el PDF digital directamente desde Servicios SBS en Línea o utiliza la carga estructurada JSON."
    );
  }

  // Verifica que si aparece un DNI en el documento, coincida con el titular autorizado
  const dniMatches: string[] = fullText.match(/\b\d{8}\b/g) ?? [];
  const extractedDniMatch = dniMatches.includes(params.expectedDni);
  if (dniMatches.length > 0 && !extractedDniMatch) {
    throw new Error(
      "El DNI detectado en el PDF oficial no coincide con el DNI autorizado en el consentimiento."
    );
  }

  const reportPeriod = extractReportPeriodFromText(
    fullText,
    params.fallbackPeriod
  );

  const sbsCodeMatch = fullText.match(/C[oó]digo\s+SBS\s*:?\s*([0-9]{6,12})/i);
  const holderMatch = fullText.match(
    /(?:Apellidos\s+y\s+Nombres|Titular|Deudor)\s*:?\s*([A-ZÁÉÍÓÚÑ\s,]{5,100})/i
  );

  // Busca líneas de tabla del reporte SBS: Entidad | Calificación | Capital | Intereses | Total
  const lines = fullText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const obligations: ProviderObligationInput[] = [];
  let availableCreditLines = 0;

  const debtLineRegex =
    /^(.{3,80}?)\s+(Normal|CPP|Problemas\s+Potenciales|Deficiente|Dudoso|P[ée]rdida)\s+(?:S\/\.?\s*)?([\d,]+\.\d{2})(?:\s+(?:S\/\.?\s*)?([\d,]+\.\d{2}))?(?:\s+(?:S\/\.?\s*)?([\d,]+\.\d{2}))?$/i;

  const creditLineRegex =
    /(?:L[ií]nea\s+de\s+Cr[ée]dito|No\s+Utilizada).*?(?:S\/\.?\s*)?([\d,]+\.\d{2})/i;

  for (const line of lines) {
    const match = line.match(debtLineRegex);
    if (match) {
      const entityName = match[1].trim();
      const rawClass = match[2].trim();
      const amount1 = parseAmount(match[3]);
      const amount3 = match[5] ? parseAmount(match[5]) : null;
      const totalBalance = amount3 ?? amount1;
      const sbsClass = normalizeSbsClassification(rawClass);

      obligations.push({
        entityName,
        creditType: "Crédito Sistema Financiero (SBS)",
        currency: "PEN",
        originalAmount: null,
        currentBalance: totalBalance,
        overdueAmount:
          sbsClass === "NORMAL" ? 0 : totalBalance,
        monthlyInstallment: null,
        status: normalizeObligationStatus(
          sbsClass === "NORMAL" ? "VIGENTE" : "VENCIDO",
          sbsClass === "NORMAL" ? 0 : 15
        ),
        contractedAt: null,
        dueAt: null,
        daysOverdue: 0,
        sbsClassification: sbsClass,
        providerRatingRaw: rawClass,
        providerScaleRaw: "SBS 0–4 (PDF Oficial)",
      });
      continue;
    }

    const lineCreditMatch = line.match(creditLineRegex);
    if (lineCreditMatch) {
      availableCreditLines += parseAmount(lineCreditMatch[1]);
    }
  }

  if (obligations.length === 0) {
    throw new Error(
      "No se pudieron identificar filas de obligaciones en el PDF de la SBS. Verifica que sea el Reporte de Deudas oficial o utiliza la carga JSON estructurada."
    );
  }

  return {
    extractedDniMatch,
    snapshot: {
      providerCode: "TITULAR_SBS_PDF",
      providerName: "Reporte de Deudas SBS (PDF aportado por el titular)",
      dataOrigin: "OFFICIAL",
      status: "SUCCESS",
      reportPeriod,
      sourceUpdatedAt: new Date().toISOString(),
      providerScaleLabel: "SBS 0–4 (Res. 11356-2008)",
      providerScoreRaw: null,
      providerRatingRaw: "Reporte Oficial PDF SBS",
      holderFullName: holderMatch?.[1]?.trim() ?? null,
      sbsCode: sbsCodeMatch?.[1]?.trim() ?? null,
      availableCreditLines,
      obligations,
      rawPayload: {
        documentType: "SBS_PDF",
        parsedObligationsCount: obligations.length,
        reportPeriod,
      },
    },
  };
}

const SOURCE_DEFAULTS: Record<
  StructuredIngestionPayload["sources"][number]["sourceType"],
  { code: ProviderCode; name: string; origin: DataOrigin }
> = {
  SBS_OFFICIAL: {
    code: "SBS_OFFICIAL",
    name: "SBS – Reporte Oficial (aportado por titular)",
    origin: "OFFICIAL",
  },
  EQUIFAX_INFOCORP: {
    code: "EQUIFAX_INFOCORP",
    name: "Equifax / Infocorp (reporte aportado por titular)",
    origin: "PRIVATE",
  },
  SENTINEL_EXPERIAN: {
    code: "SENTINEL_EXPERIAN",
    name: "Sentinel / Experian (reporte aportado por titular)",
    origin: "PRIVATE",
  },
  XCHANGE_CCL: {
    code: "XCHANGE_CCL",
    name: "Xchange / CCL RNPM (reporte aportado por titular)",
    origin: "PRIVATE",
  },
  TITULAR_JSON_REPORT: {
    code: "TITULAR_JSON_REPORT",
    name: "Reporte Crediticio Estructurado (titular)",
    origin: "PRIVATE",
  },
};

export function parseStructuredTitularJson(rawJson: unknown): {
  payload: StructuredIngestionPayload;
  snapshots: ProviderSnapshotResult[];
} {
  const parsed = structuredIngestionPayloadSchema.safeParse(rawJson);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    throw new Error(
      `JSON de reporte inválido (${firstIssue?.path.join(".") || "raíz"}): ${firstIssue?.message ?? "estructura incorrecta"}.`
    );
  }

  const payload = parsed.data;
  const snapshots: ProviderSnapshotResult[] = payload.sources.map((src) => {
    const defaults = SOURCE_DEFAULTS[src.sourceType];
    return {
      providerCode: defaults.code,
      providerName: src.sourceLabel ?? defaults.name,
      dataOrigin: src.dataOrigin ?? defaults.origin,
      status: src.obligations.length > 0 ? "SUCCESS" : "NO_DATA",
      reportPeriod: src.reportPeriod,
      sourceUpdatedAt: src.sourceUpdatedAt ?? new Date().toISOString(),
      providerScaleLabel: src.providerScaleLabel,
      providerScoreRaw: src.providerScoreRaw,
      providerRatingRaw: src.providerRatingRaw,
      holderFullName: payload.holderFullName ?? null,
      sbsCode: payload.sbsCode ?? null,
      availableCreditLines: src.availableCreditLines,
      obligations: src.obligations.map((ob) => ({
        ...ob,
        sbsClassification: normalizeSbsClassification(ob.sbsClassification),
        status: normalizeObligationStatus(ob.status, ob.daysOverdue),
      })),
      rawPayload: src as unknown as Record<string, unknown>,
    };
  });

  return { payload, snapshots };
}
