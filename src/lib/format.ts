import type {
  DocumentSourceType,
  ExtractionMethod,
  ObligationStatus,
  SbsClassification,
} from "@/types/credit";

export function formatCurrency(amount: number, currency = "PEN"): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat("es-PE", {
    style: "currency",
    currency: currency === "USD" ? "USD" : "PEN",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function formatDatePE(value: string | Date | null | undefined): string {
  if (!value) return "No informada";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "No informada";
  return new Intl.DateTimeFormat("es-PE", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  }).format(date);
}

export function formatDateTimePE(
  value: string | Date | null | undefined
): string {
  if (!value) return "No informada";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "No informada";
  return new Intl.DateTimeFormat("es-PE", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function maskDni(dniOrLast4: string): string {
  const clean = dniOrLast4.replace(/\D/g, "");
  const last4 = clean.slice(-4).padStart(4, "*");
  return `••••${last4}`;
}

export function getCurrentPeriod(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

export const SBS_CLASSIFICATION_META: Record<
  SbsClassification,
  {
    code: string;
    label: string;
    shortLabel: string;
    daysRange: string;
    badgeClass: string;
    hex: string;
    severityOrder: number;
  }
> = {
  NORMAL: {
    code: "0",
    label: "Normal",
    shortLabel: "Normal",
    daysRange: "0 – 8 días",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
    hex: "#059669",
    severityOrder: 0,
  },
  CPP: {
    code: "1",
    label: "Problemas Potenciales (CPP)",
    shortLabel: "CPP",
    daysRange: "9 – 30 días",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    hex: "#d97706",
    severityOrder: 1,
  },
  DEFICIENTE: {
    code: "2",
    label: "Deficiente",
    shortLabel: "Deficiente",
    daysRange: "31 – 60 días",
    badgeClass: "bg-orange-50 text-orange-800 border-orange-200",
    hex: "#ea580c",
    severityOrder: 2,
  },
  DUDOSO: {
    code: "3",
    label: "Dudoso",
    shortLabel: "Dudoso",
    daysRange: "61 – 120 días",
    badgeClass: "bg-rose-50 text-rose-800 border-rose-200",
    hex: "#e11d48",
    severityOrder: 3,
  },
  PERDIDA: {
    code: "4",
    label: "Pérdida",
    shortLabel: "Pérdida",
    daysRange: "> 120 días",
    badgeClass: "bg-red-100 text-red-900 border-red-300",
    hex: "#991b1b",
    severityOrder: 4,
  },
  SIN_CALIFICACION: {
    code: "—",
    label: "No informada en documento",
    shortLabel: "Sin calif.",
    daysRange: "No informado",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
    hex: "#64748b",
    severityOrder: -1,
  },
};

export const DOCUMENT_SOURCE_META: Record<
  DocumentSourceType,
  {
    label: string;
    shortLabel: string;
    badgeClass: string;
    priority: number;
  }
> = {
  SBS: {
    label: "Reporte de Deudas SBS",
    shortLabel: "SBS",
    badgeClass: "bg-blue-50 text-blue-800 border-blue-200",
    priority: 100,
  },
  BANK_STATEMENT: {
    label: "Estado de Cuenta Bancario",
    shortLabel: "Estado de Cuenta",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
    priority: 90,
  },
  LOAN_CARD_REPORT: {
    label: "Reporte de Préstamo / Tarjeta",
    shortLabel: "Préstamo / Tarjeta",
    badgeClass: "bg-teal-50 text-teal-800 border-teal-200",
    priority: 85,
  },
  EQUIFAX_INFOCORP: {
    label: "Reporte Equifax / Infocorp",
    shortLabel: "Equifax / Infocorp",
    badgeClass: "bg-violet-50 text-violet-800 border-violet-200",
    priority: 80,
  },
  SENTINEL: {
    label: "Reporte Sentinel",
    shortLabel: "Sentinel",
    badgeClass: "bg-indigo-50 text-indigo-800 border-indigo-200",
    priority: 78,
  },
  OTHER_FINANCIAL: {
    label: "Otro Documento Financiero",
    shortLabel: "Otro Documento",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
    priority: 60,
  },
};

export const OBLIGATION_STATUS_META: Record<
  ObligationStatus,
  { label: string; badgeClass: string }
> = {
  VIGENTE: {
    label: "Vigente",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  VENCIDO: {
    label: "Vencido",
    badgeClass: "bg-rose-50 text-rose-800 border-rose-200",
  },
  REFINANCIADO: {
    label: "Refinanciado",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  JUDICIAL: {
    label: "Cobranza Judicial",
    badgeClass: "bg-red-100 text-red-900 border-red-300",
  },
  CASTIGADO: {
    label: "Castigado",
    badgeClass: "bg-red-100 text-red-900 border-red-300",
  },
  CANCELADO: {
    label: "Cancelado",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
  },
  NO_DETERMINADO: {
    label: "No determinado",
    badgeClass: "bg-slate-50 text-slate-600 border-slate-300",
  },
};

export const EXTRACTION_METHOD_LABELS: Record<ExtractionMethod, string> = {
  PDF_TEXT: "Extracción PDF",
  IMAGE_OCR: "OCR Imagen",
  COPIED_TEXT: "Texto pegado",
  MANUAL_FORM: "Registro manual",
};
