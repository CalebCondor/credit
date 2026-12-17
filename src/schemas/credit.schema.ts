import { z } from "zod";

export const dniSchema = z
  .string()
  .trim()
  .regex(/^\d{8}$/, "El DNI peruano debe contener exactamente 8 dígitos numéricos.")
  .refine(
    (val) => !/^(\d)\1{7}$/.test(val),
    "El número de DNI ingresado no tiene un formato válido."
  );

export const periodSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "El periodo debe tener el formato YYYY-MM.");

export const documentSourceTypeSchema = z.enum([
  "SBS",
  "EQUIFAX_INFOCORP",
  "SENTINEL",
  "BANK_STATEMENT",
  "LOAN_CARD_REPORT",
  "OTHER_FINANCIAL",
]);

export const sbsClassificationSchema = z.enum([
  "NORMAL",
  "CPP",
  "DEFICIENTE",
  "DUDOSO",
  "PERDIDA",
  "SIN_CALIFICACION",
]);

export const obligationStatusSchema = z.enum([
  "VIGENTE",
  "VENCIDO",
  "REFINANCIADO",
  "JUDICIAL",
  "CASTIGADO",
  "CANCELADO",
  "NO_DETERMINADO",
]);

export const paymentStatusSchema = z.enum([
  "PUNTUAL",
  "ATRASO_LEVE",
  "MOROSO",
  "REFINANCIADO",
  "CANCELADO",
  "SIN_REPORTE",
]);

export const LEGAL_CONSENT_VERSION = "LPDP-PE-29733-PERSONAL-v2.0";

export const LEGAL_CONSENT_TEXT =
  "Declaro ser el titular del DNI ingresado y autorizo expresamente, conforme a la Ley N.° 29733 (Ley de Protección de Datos Personales del Perú), el procesamiento, cifrado y consolidación de los reportes y documentos financieros que yo mismo importo en esta plataforma personal. Reconozco que el sistema no consulta bases externas ni información de terceros y que puedo eliminar mis documentos o revocar esta autorización en cualquier momento.";

export const grantConsentSchema = z.object({
  dni: dniSchema,
  holderFullName: z
    .string()
    .trim()
    .max(150, "El nombre del titular es demasiado largo.")
    .optional()
    .default(""),
  purpose: z
    .string()
    .trim()
    .min(5, "Especifica la finalidad.")
    .max(200)
    .optional()
    .default("Consolidación personal de reportes crediticios propios del titular"),
  acceptedTerms: z.literal(true, {
    error:
      "Debes confirmar que eres el titular del DNI y autorizar el procesamiento (Ley N.° 29733).",
  }),
});

export const manualObligationInputSchema = z.object({
  entityName: z.string().trim().min(2, "Ingresa el nombre de la entidad.").max(160),
  creditType: z.string().trim().min(2, "Ingresa el tipo de crédito.").max(100),
  currency: z.enum(["PEN", "USD"]).default("PEN"),
  originalAmount: z.number().min(0).nullable().optional().default(null),
  currentBalance: z.number().min(0),
  overdueAmount: z.number().min(0).nullable().optional().default(null),
  monthlyInstallment: z.number().min(0).nullable().optional().default(null),
  status: obligationStatusSchema.default("NO_DETERMINADO"),
  contractedAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional()
    .default(null),
  dueAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional()
    .default(null),
  daysOverdue: z.number().int().min(0).max(3650).nullable().optional().default(null),
  sbsClassification: sbsClassificationSchema.default("SIN_CALIFICACION"),
  providerRatingRaw: z.string().trim().max(80).nullable().optional().default(null),
  accountReference: z.string().trim().max(80).nullable().optional().default(null),
});

export const manualDocumentImportSchema = z.object({
  dni: dniSchema,
  holderFullName: z.string().trim().max(150).optional().default(""),
  acceptedTerms: z.literal(true, {
    error: "Debes aceptar la declaración de titularidad (Ley N.° 29733).",
  }),
  sourceType: documentSourceTypeSchema,
  sourceLabel: z.string().trim().min(2).max(140).optional(),
  reportPeriod: periodSchema,
  documentIssuedAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional()
    .default(null),
  providerScoreRaw: z.string().trim().max(40).nullable().optional().default(null),
  providerRatingRaw: z.string().trim().max(80).nullable().optional().default(null),
  availableCreditLines: z.number().min(0).nullable().optional().default(null),
  obligations: z
    .array(manualObligationInputSchema)
    .min(1, "Agrega al menos una obligación financiera.")
    .max(100),
});

export const revokeConsentSchema = z.object({
  consentId: z.string().uuid("Identificador de consentimiento inválido."),
  reason: z
    .string()
    .trim()
    .min(3, "Indica el motivo de revocación.")
    .max(250),
});

export type GrantConsentInput = z.infer<typeof grantConsentSchema>;
export type ManualDocumentImportInput = z.infer<
  typeof manualDocumentImportSchema
>;
