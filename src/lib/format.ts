import type {
  CreditHealthBand,
  DataOrigin,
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
  if (!value) return "No disponible";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "No disponible";
  return new Intl.DateTimeFormat("es-PE", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  }).format(date);
}

export function formatDateTimePE(
  value: string | Date | null | undefined
): string {
  if (!value) return "No disponible";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "No disponible";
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
    code: "-",
    label: "Sin calificación",
    shortLabel: "Sin calif.",
    daysRange: "N/A",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
    hex: "#64748b",
    severityOrder: -1,
  },
};

export const HEALTH_BAND_META: Record<
  CreditHealthBand,
  { label: string; badgeClass: string; barClass: string }
> = {
  EXCELENTE: {
    label: "Salud Crediticia Excelente",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
    barClass: "bg-emerald-600",
  },
  BUENA: {
    label: "Salud Crediticia Buena",
    badgeClass: "bg-teal-50 text-teal-800 border-teal-200",
    barClass: "bg-teal-600",
  },
  MODERADA: {
    label: "Atención Preventiva",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    barClass: "bg-amber-500",
  },
  RIESGO_ALTO: {
    label: "Riesgo Crediticio Alto",
    badgeClass: "bg-orange-50 text-orange-800 border-orange-200",
    barClass: "bg-orange-600",
  },
  CRITICA: {
    label: "Situación Crediticia Crítica",
    badgeClass: "bg-red-50 text-red-800 border-red-200",
    barClass: "bg-red-600",
  },
  SIN_DATOS: {
    label: "Sin Información Reportada",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
    barClass: "bg-slate-400",
  },
};

export const DATA_ORIGIN_META: Record<
  DataOrigin,
  { label: string; badgeClass: string }
> = {
  OFFICIAL: {
    label: "Fuente Oficial",
    badgeClass: "bg-blue-50 text-blue-800 border-blue-200",
  },
  PRIVATE: {
    label: "Central Privada",
    badgeClass: "bg-violet-50 text-violet-800 border-violet-200",
  },
  HISTORICAL: {
    label: "Histórico",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
  },
};

export const OBLIGATION_STATUS_LABELS: Record<ObligationStatus, string> = {
  VIGENTE: "Vigente",
  VENCIDO: "Vencido",
  REFINANCIADO: "Refinanciado",
  JUDICIAL: "Cobranza Judicial",
  CASTIGADO: "Castigado",
  CANCELADO: "Cancelado",
};
