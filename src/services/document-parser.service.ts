import "server-only";
import { extractText } from "unpdf";
import { DOCUMENT_SOURCE_META } from "@/lib/format";
import type {
  DniMatchStatus,
  DocumentSourceType,
  ExtractedObligationInput,
  ExtractionMethod,
  ObligationStatus,
  SbsClassification,
} from "@/types/credit";
import { canonicalizeEntity, findKnownEntityInText } from "./consolidation.service";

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

export interface ParsedFinancialDocument {
  extractionMethod: ExtractionMethod;
  sourceType: DocumentSourceType;
  sourceLabel: string;
  reportPeriod: string;
  documentIssuedAt: string | null;
  sourceUpdatedAt: string | null;
  dniMatchStatus: DniMatchStatus;
  holderFullName: string | null;
  sbsCode: string | null;
  providerScaleLabel: string | null;
  providerScoreRaw: string | null;
  providerRatingRaw: string | null;
  availableCreditLines: number | null;
  extractedText: string;
  obligations: ExtractedObligationInput[];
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

/**
 * Solo asigna un estado si el texto del documento lo demuestra explícitamente.
 * Nunca asume VIGENTE ni CANCELADO cuando no hay evidencia documental.
 */
export function detectExplicitStatus(raw: string): ObligationStatus {
  const text = raw
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (/\b(CANCELAD[OA]|PAGAD[OA]\s+TOTAL|LIQUIDAD[OA]|EXTINGUID[OA])\b/.test(text)) {
    return "CANCELADO";
  }
  if (/\bCASTIGAD[OA]\b/.test(text)) return "CASTIGADO";
  if (/\b(JUDICIAL|COBRANZA\s+JUDICIAL)\b/.test(text)) return "JUDICIAL";
  if (/\b(REFINANCIAD[OA]|REESTRUCTURAD[OA])\b/.test(text)) return "REFINANCIADO";
  if (/\b(VENCID[OA]|EN\s+MORA|MOROS[OA]|ATRASAD[OA])\b/.test(text)) return "VENCIDO";
  if (/\b(VIGENTE|AL\s+DIA|ACTIVO)\b/.test(text)) return "VIGENTE";
  return "NO_DETERMINADO";
}

export function detectDocumentSource(
  text: string,
  fileName = ""
): DocumentSourceType {
  const combined = `${fileName}\n${text}`
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (
    combined.includes("SUPERINTENDENCIA DE BANCA") ||
    combined.includes("REPORTE DE DEUDAS") ||
    combined.includes("CODIGO SBS") ||
    combined.includes("SERVICIOS SBS")
  ) {
    return "SBS";
  }
  if (combined.includes("INFOCORP") || combined.includes("EQUIFAX")) {
    return "EQUIFAX_INFOCORP";
  }
  if (
    combined.includes("SENTINEL") ||
    combined.includes("MI SENTINEL") ||
    combined.includes("EXPERIAN")
  ) {
    return "SENTINEL";
  }
  if (
    combined.includes("ESTADO DE CUENTA") ||
    combined.includes("PAGO MINIMO") ||
    combined.includes("PAGO TOTAL DEL MES") ||
    combined.includes("CICLO DE FACTURACION")
  ) {
    return "BANK_STATEMENT";
  }
  if (
    combined.includes("CRONOGRAMA") ||
    combined.includes("PRESTAMO") ||
    combined.includes("AMORTIZACION") ||
    combined.includes("TARJETA DE CREDITO")
  ) {
    return "LOAN_CARD_REPORT";
  }
  return "OTHER_FINANCIAL";
}

function parseMoneyAmount(raw: string): number {
  const cleaned = raw.replace(/[S/$USD,\s]/gi, "").trim();
  const num = Number.parseFloat(cleaned);
  return Number.isFinite(num) ? num : 0;
}

function parseFlexibleDateToIso(text: string): string | null {
  const dmy = text.match(/\b(0?[1-9]|[12]\d|3[01])[/-](0?[1-9]|1[0-2])[/-](20\d{2})\b/);
  if (dmy) {
    const day = dmy[1].padStart(2, "0");
    const month = dmy[2].padStart(2, "0");
    return `${dmy[3]}-${month}-${day}`;
  }
  const ymd = text.match(/\b(20\d{2})[-/](0[1-9]|1[0-2])[-/](0[1-9]|[12]\d|3[01])\b/);
  if (ymd) {
    return `${ymd[1]}-${ymd[2]}-${ymd[3]}`;
  }
  return null;
}

function extractIssuedDate(text: string): string | null {
  const labeled = text.match(
    /(?:Fecha\s+de\s+(?:Emisi[oó]n|Corte|Actualizaci[oó]n|Reporte)|Emitido\s+el|Al\s+cierre\s+de)\s*:?\s*([^\n]{6,30})/i
  );
  if (labeled) {
    const parsed = parseFlexibleDateToIso(labeled[1]);
    if (parsed) return parsed;
  }
  return parseFlexibleDateToIso(text);
}

function extractReportPeriod(
  text: string,
  issuedAt: string | null,
  fallbackPeriod: string
): string {
  const labeledPeriod = text.match(
    /(?:Mes\s+Reportado|Periodo|Per[ií]odo\s+de\s+Reporte)\s*:?\s*([^\n]{4,30})/i
  );
  if (labeledPeriod) {
    const iso = labeledPeriod[1].match(/\b(20\d{2})[-/](0[1-9]|1[0-2])\b/);
    if (iso) return `${iso[1]}-${iso[2]}`;
    const word = labeledPeriod[1].match(
      /\b(ENERO|FEBRERO|MARZO|ABRIL|MAYO|JUNIO|JULIO|AGOSTO|SETIEMBRE|SEPTIEMBRE|OCTUBRE|NOVIEMBRE|DICIEMBRE)\s+(?:DE\s+)?(20\d{2})\b/i
    );
    if (word) {
      const m = SPANISH_MONTHS[word[1].toUpperCase()];
      if (m) return `${word[2]}-${m}`;
    }
  }

  const wordAnywhere = text.match(
    /\b(ENERO|FEBRERO|MARZO|ABRIL|MAYO|JUNIO|JULIO|AGOSTO|SETIEMBRE|SEPTIEMBRE|OCTUBRE|NOVIEMBRE|DICIEMBRE)\s+(?:DE\s+)?(20\d{2})\b/i
  );
  if (wordAnywhere) {
    const m = SPANISH_MONTHS[wordAnywhere[1].toUpperCase()];
    if (m) return `${wordAnywhere[2]}-${m}`;
  }

  if (issuedAt) return issuedAt.slice(0, 7);
  return fallbackPeriod;
}

function extractProviderMetadata(
  sourceType: DocumentSourceType,
  text: string
): {
  scaleLabel: string | null;
  scoreRaw: string | null;
  ratingRaw: string | null;
} {
  const scoreMatch = text.match(
    /(?:Score(?:\s+Crediticio|\s+Infocorp|\s+Sentinel)?|Puntaje(?:\s+Crediticio)?)\s*:?\s*(\d{2,4})\b/i
  );
  const semaphoreMatch = text.match(
    /(?:Sem[aá]foro|Nivel\s+de\s+Riesgo)\s*:?\s*(Verde|Ambar|[ÁA]mbar|Amarillo|Rojo|Bajo|Medio|Alto|Normal)/i
  );

  if (sourceType === "SBS") {
    return {
      scaleLabel: "SBS 0–4 (Res. 11356-2008)",
      scoreRaw: null,
      ratingRaw: null,
    };
  }
  if (sourceType === "EQUIFAX_INFOCORP") {
    return {
      scaleLabel: "Escala Equifax / Infocorp",
      scoreRaw: scoreMatch?.[1] ?? null,
      ratingRaw: semaphoreMatch?.[1] ?? null,
    };
  }
  if (sourceType === "SENTINEL") {
    return {
      scaleLabel: "Escala Sentinel",
      scoreRaw: scoreMatch?.[1] ?? null,
      ratingRaw: semaphoreMatch?.[1] ?? null,
    };
  }

  return {
    scaleLabel: DOCUMENT_SOURCE_META[sourceType].label,
    scoreRaw: scoreMatch?.[1] ?? null,
    ratingRaw: semaphoreMatch?.[1] ?? null,
  };
}

/**
 * Parsea el texto extraído (vía PDF o OCR de imagen) sin inventar datos faltantes.
 */
export function parseFinancialDocumentText(params: {
  fullText: string;
  fileName: string;
  expectedDni: string;
  fallbackPeriod: string;
  extractionMethod: ExtractionMethod;
  sourceOverride?: DocumentSourceType | null;
}): ParsedFinancialDocument {
  const fullText = params.fullText.trim();
  if (fullText.length < 15) {
    throw new Error(
      "No se pudo extraer texto legible del documento. Si subiste un PDF escaneado como imagen, conviértelo a imagen (PNG/JPG) para procesarlo con OCR o sube el PDF digital original."
    );
  }

  // Validación estricta de titularidad del DNI:
  // Si el documento contiene DNIs explícitos junto a etiquetas de documento y ninguno coincide, se bloquea.
  const labeledDnis: string[] = [];
  const labeledDniRegex =
    /(?:DNI|D\.N\.I\.|N[°º]?\s*Doc(?:umento)?|Doc\.?\s*Identidad)\s*:?\s*(\d{8})\b/gi;
  let m: RegExpExecArray | null;
  while ((m = labeledDniRegex.exec(fullText)) !== null) {
    labeledDnis.push(m[1]);
  }
  const allEightDigits: string[] = fullText.match(/\b\d{8}\b/g) ?? [];

  let dniMatchStatus: DniMatchStatus = "NOT_FOUND_IN_DOC";
  if (
    labeledDnis.includes(params.expectedDni) ||
    allEightDigits.includes(params.expectedDni)
  ) {
    dniMatchStatus = "MATCHED";
  } else if (labeledDnis.length > 0) {
    throw new Error(
      "El DNI detectado en el documento no coincide con el DNI del titular declarado. Esta plataforma solo procesa documentos propios del titular."
    );
  }

  const sourceType =
    params.sourceOverride ?? detectDocumentSource(fullText, params.fileName);
  const sourceLabel = DOCUMENT_SOURCE_META[sourceType].label;
  const documentIssuedAt = extractIssuedDate(fullText);
  const reportPeriod = extractReportPeriod(
    fullText,
    documentIssuedAt,
    params.fallbackPeriod
  );

  const sbsCodeMatch = fullText.match(/C[oó]digo\s+SBS\s*:?\s*([0-9]{6,12})/i);
  const holderMatch = fullText.match(
    /(?:Apellidos\s+y\s+Nombres|Titular|Deudor|Cliente)\s*:?\s*([A-ZÁÉÍÓÚÑ\s,]{5,100})/i
  );

  const providerMeta = extractProviderMetadata(sourceType, fullText);

  const lines = fullText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const obligations: ExtractedObligationInput[] = [];
  let availableCreditLines: number | null = null;

  // 1. Filas tipo Reporte SBS / Centrales: Entidad | Calificación | Monto(s)
  const tabularBureauRegex =
    /^(.{3,85}?)\s+(Normal|CPP|Problemas\s+Potenciales|Deficiente|Dudoso|P[ée]rdida)\s+(?:(S\/\.?|US\$|USD)\s*)?([\d,]+\.\d{2})(?:\s+(?:(?:S\/\.?|US\$|USD)\s*)?([\d,]+\.\d{2}))?(?:\s+(?:(?:S\/\.?|US\$|USD)\s*)?([\d,]+\.\d{2}))?/i;

  const creditLineRegex =
    /(?:L[ií]nea\s+de\s+Cr[ée]dito(?:\s+No\s+Utilizada|\s+Disponible)?|Disponible\s+en\s+L[ií]nea).*?(?:S\/\.?\s*)?([\d,]+\.\d{2})/i;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];

    const lineCreditMatch = line.match(creditLineRegex);
    if (lineCreditMatch) {
      const val = parseMoneyAmount(lineCreditMatch[1]);
      availableCreditLines = (availableCreditLines ?? 0) + val;
    }

    const tabMatch = line.match(tabularBureauRegex);
    if (tabMatch) {
      const rawEntity = tabMatch[1].trim();
      const rawClass = tabMatch[2].trim();
      const currency: "PEN" | "USD" =
        tabMatch[3] && /USD|US\$/i.test(tabMatch[3]) ? "USD" : "PEN";
      const amount1 = parseMoneyAmount(tabMatch[4]);
      const amount3 = tabMatch[6] ? parseMoneyAmount(tabMatch[6]) : null;
      const totalBalance = amount3 ?? amount1;
      const sbsClass = normalizeSbsClassification(rawClass);
      const explicitStatus = detectExplicitStatus(line);
      const daysMatch = line.match(/(\d{1,4})\s*d[ií]as?\s*(?:de\s*)?atraso/i);

      obligations.push({
        entityName: canonicalizeEntity(rawEntity).displayName,
        creditType:
          sourceType === "SBS"
            ? "Crédito Sistema Financiero"
            : "Obligación Reportada",
        currency,
        originalAmount: null,
        currentBalance: totalBalance,
        overdueAmount: null,
        monthlyInstallment: null,
        status: explicitStatus,
        contractedAt: null,
        dueAt: null,
        daysOverdue: daysMatch ? Number.parseInt(daysMatch[1], 10) : null,
        sbsClassification: sbsClass,
        providerRatingRaw: rawClass,
        providerScaleRaw: providerMeta.scaleLabel,
        accountReference: null,
        sourceReference: `${params.fileName} · Línea ${i + 1}`,
        paymentHistory: [],
      });
    }
  }

  // 2. Estados de cuenta bancarios / reportes individuales de préstamo o tarjeta
  if (obligations.length === 0) {
    const detectedEntity = findKnownEntityInText(fullText);
    const totalBalanceMatch = fullText.match(
      /(?:Deuda\s+Total|Saldo\s+Total|Saldo\s+Deudor|Saldo\s+Capital|Saldo\s+Pendiente|Pago\s+Total(?:\s+del\s+Mes)?)\s*:?\s*(?:(S\/\.?|US\$|USD)\s*)?([\d,]+\.\d{2})/i
    );

    if (detectedEntity && totalBalanceMatch) {
      const currency: "PEN" | "USD" =
        totalBalanceMatch[1] && /USD|US\$/i.test(totalBalanceMatch[1])
          ? "USD"
          : "PEN";
      const currentBalance = parseMoneyAmount(totalBalanceMatch[2]);

      const overdueMatch = fullText.match(
        /(?:Deuda\s+Vencida|Monto\s+Vencido|Importe\s+Vencido)\s*:?\s*(?:(?:S\/\.?|US\$|USD)\s*)?([\d,]+\.\d{2})/i
      );
      const installmentMatch = fullText.match(
        /(?:Cuota\s+(?:Mensual|del\s+Mes)|Pago\s+M[ií]nimo)\s*:?\s*(?:(?:S\/\.?|US\$|USD)\s*)?([\d,]+\.\d{2})/i
      );
      const originalMatch = fullText.match(
        /(?:Monto\s+(?:Original|Desembolsado|Aprobado)|Capital\s+Inicial)\s*:?\s*(?:(?:S\/\.?|US\$|USD)\s*)?([\d,]+\.\d{2})/i
      );
      const dueMatch = fullText.match(
        /(?:Fecha\s+de\s+Vencimiento|[ÚU]ltimo\s+D[ií]a\s+de\s+Pago)\s*:?\s*([^\n]{6,25})/i
      );
      const daysMatch = fullText.match(/(\d{1,4})\s*d[ií]as?\s*(?:de\s*)?atraso/i);
      const ratingMatch = fullText.match(
        /(?:Calificaci[oó]n(?:\s+SBS)?)\s*:?\s*(Normal|CPP|Problemas\s+Potenciales|Deficiente|Dudoso|P[ée]rdida)/i
      );
      const cardType = /Tarjeta\s+de\s+Cr[ée]dito|Visa|Mastercard|Amex/i.test(
        fullText
      )
        ? "Tarjeta de Crédito"
        : /Hipotecar/i.test(fullText)
          ? "Crédito Hipotecario"
          : /Vehicular/i.test(fullText)
            ? "Crédito Vehicular"
            : /Pr[ée]stamo|Consumo/i.test(fullText)
              ? "Préstamo Personal"
              : "Obligación Bancaria";

      obligations.push({
        entityName: detectedEntity.displayName,
        creditType: cardType,
        currency,
        originalAmount: originalMatch ? parseMoneyAmount(originalMatch[1]) : null,
        currentBalance,
        overdueAmount: overdueMatch ? parseMoneyAmount(overdueMatch[1]) : null,
        monthlyInstallment: installmentMatch
          ? parseMoneyAmount(installmentMatch[1])
          : null,
        status: detectExplicitStatus(fullText),
        contractedAt: null,
        dueAt: dueMatch ? parseFlexibleDateToIso(dueMatch[1]) : null,
        daysOverdue: daysMatch ? Number.parseInt(daysMatch[1], 10) : null,
        sbsClassification: ratingMatch
          ? normalizeSbsClassification(ratingMatch[1])
          : "SIN_CALIFICACION",
        providerRatingRaw: ratingMatch?.[1] ?? providerMeta.ratingRaw,
        providerScaleRaw: providerMeta.scaleLabel,
        accountReference: null,
        sourceReference: `${params.fileName} · Resumen extraído`,
        paymentHistory: [],
      });
    }
  }

  // 3. Fallback estructurado: líneas con entidad financiera peruana conocida + monto explícito
  if (obligations.length === 0) {
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const entity = findKnownEntityInText(line);
      if (!entity) continue;
      const amountMatch = line.match(/(?:(S\/\.?|US\$|USD)\s*)?([\d,]+\.\d{2})/);
      if (!amountMatch) continue;

      const currency: "PEN" | "USD" =
        amountMatch[1] && /USD|US\$/i.test(amountMatch[1]) ? "USD" : "PEN";
      const balance = parseMoneyAmount(amountMatch[2]);
      const sbsMatch = line.match(
        /\b(Normal|CPP|Deficiente|Dudoso|P[ée]rdida)\b/i
      );

      obligations.push({
        entityName: entity.displayName,
        creditType: "Obligación Financiera",
        currency,
        originalAmount: null,
        currentBalance: balance,
        overdueAmount: null,
        monthlyInstallment: null,
        status: detectExplicitStatus(line),
        contractedAt: null,
        dueAt: null,
        daysOverdue: null,
        sbsClassification: sbsMatch
          ? normalizeSbsClassification(sbsMatch[1])
          : "SIN_CALIFICACION",
        providerRatingRaw: sbsMatch?.[1] ?? null,
        providerScaleRaw: providerMeta.scaleLabel,
        accountReference: null,
        sourceReference: `${params.fileName} · Línea ${i + 1}`,
        paymentHistory: [],
      });
    }
  }

  if (obligations.length === 0) {
    throw new Error(
      "No se lograron identificar entidades financieras y montos en el documento. Verifica que sea un PDF digital o una imagen nítida, o usa el registro manual para incorporar este documento sin perder trazabilidad."
    );
  }

  return {
    extractionMethod: params.extractionMethod,
    sourceType,
    sourceLabel,
    reportPeriod,
    documentIssuedAt,
    sourceUpdatedAt: documentIssuedAt
      ? `${documentIssuedAt}T00:00:00.000Z`
      : null,
    dniMatchStatus,
    holderFullName: holderMatch?.[1]?.trim() ?? null,
    sbsCode: sbsCodeMatch?.[1]?.trim() ?? null,
    providerScaleLabel: providerMeta.scaleLabel,
    providerScoreRaw: providerMeta.scoreRaw,
    providerRatingRaw: providerMeta.ratingRaw,
    availableCreditLines,
    extractedText: fullText,
    obligations,
  };
}

export async function parseUploadedPdfOrImage(params: {
  buffer: Uint8Array;
  fileName: string;
  mimeType: string;
  expectedDni: string;
  fallbackPeriod: string;
  sourceOverride?: DocumentSourceType | null;
}): Promise<ParsedFinancialDocument> {
  const isPdf =
    params.mimeType === "application/pdf" ||
    params.fileName.toLowerCase().endsWith(".pdf");

  if (isPdf) {
    const { text: rawPages } = await extractText(params.buffer, {
      mergePages: true,
    });
    const fullText = Array.isArray(rawPages)
      ? rawPages.join("\n")
      : String(rawPages ?? "");

    return parseFinancialDocumentText({
      fullText,
      fileName: params.fileName,
      expectedDni: params.expectedDni,
      fallbackPeriod: params.fallbackPeriod,
      extractionMethod: "PDF_TEXT",
      sourceOverride: params.sourceOverride,
    });
  }

  // OCR real para imágenes (PNG, JPG, WEBP) mediante Tesseract.js en español
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("spa");
  try {
    const result = await worker.recognize(Buffer.from(params.buffer));
    return parseFinancialDocumentText({
      fullText: result.data.text ?? "",
      fileName: params.fileName,
      expectedDni: params.expectedDni,
      fallbackPeriod: params.fallbackPeriod,
      extractionMethod: "IMAGE_OCR",
      sourceOverride: params.sourceOverride,
    });
  } finally {
    await worker.terminate();
  }
}
