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
]);

export const paymentStatusSchema = z.enum([
  "PUNTUAL",
  "ATRASO_LEVE",
  "MOROSO",
  "REFINANCIADO",
  "CANCELADO",
  "SIN_REPORTE",
]);

export const selectableLiveProviderSchema = z.enum([
  "SBS_OFFICIAL",
  "EQUIFAX_INFOCORP",
  "SENTINEL_EXPERIAN",
  "XCHANGE_CCL",
  "RENIEC_IDENTITY",
]);

export const LEGAL_CONSENT_VERSION = "LPDP-PE-29733-v1.0";

export const LEGAL_CONSENT_TEXT =
  "Autorizo de manera previa, expresa, informada e inequívoca, conforme a la Ley N.° 29733 (Ley de Protección de Datos Personales del Perú) y la Ley N.° 27489 (Centrales Privadas de Información de Riesgos), la consulta, consolidación y análisis de mi información crediticia ante fuentes autorizadas y/o documentos oficiales que yo proporcione, exclusivamente para evaluar mi situación financiera personal. Reconozco mi derecho a revocar este consentimiento y ejercer mis derechos ARCO en cualquier momento.";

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
    .min(5, "Especifica la finalidad de la consulta.")
    .max(200, "La finalidad es demasiado larga.")
    .optional()
    .default("Consulta personal de historial crediticio por el titular"),
  scope: z
    .array(selectableLiveProviderSchema)
    .min(1, "Selecciona al menos una fuente autorizada en el alcance."),
  acceptedTerms: z.literal(true, {
    error:
      "Es obligatorio contar con la autorización expresa del titular (Ley N.° 29733).",
  }),
});

export const executeCreditQuerySchema = z.object({
  dni: dniSchema,
  consentId: z.string().uuid("Identificador de consentimiento inválido."),
  reportPeriod: periodSchema.optional(),
  providers: z
    .array(selectableLiveProviderSchema)
    .min(1, "Selecciona al menos un proveedor crediticio."),
});

export const paymentHistoryItemSchema = z.object({
  period: periodSchema,
  sbsClassification: sbsClassificationSchema,
  daysOverdue: z.number().int().min(0).max(3650),
  balance: z.number().min(0),
  paymentStatus: paymentStatusSchema,
});

export const ingestedObligationSchema = z.object({
  entityName: z.string().trim().min(2).max(160),
  creditType: z.string().trim().min(2).max(100),
  currency: z.enum(["PEN", "USD"]).default("PEN"),
  originalAmount: z.number().min(0).nullable().optional().default(null),
  currentBalance: z.number().min(0),
  overdueAmount: z.number().min(0).optional().default(0),
  monthlyInstallment: z.number().min(0).nullable().optional().default(null),
  status: obligationStatusSchema.default("VIGENTE"),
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
  daysOverdue: z.number().int().min(0).max(3650).default(0),
  sbsClassification: sbsClassificationSchema.default("NORMAL"),
  providerRatingRaw: z.string().trim().max(80).nullable().optional().default(null),
  providerScaleRaw: z.string().trim().max(80).nullable().optional().default(null),
  accountReference: z.string().trim().max(80).nullable().optional().default(null),
  paymentHistory: z.array(paymentHistoryItemSchema).max(60).optional().default([]),
});

export const structuredReportSourceSchema = z.object({
  sourceType: z.enum([
    "SBS_OFFICIAL",
    "EQUIFAX_INFOCORP",
    "SENTINEL_EXPERIAN",
    "XCHANGE_CCL",
    "TITULAR_JSON_REPORT",
  ]),
  sourceLabel: z.string().trim().min(2).max(120).optional(),
  dataOrigin: z.enum(["OFFICIAL", "PRIVATE", "HISTORICAL"]).optional(),
  reportPeriod: periodSchema,
  sourceUpdatedAt: z.string().datetime().nullable().optional().default(null),
  providerScaleLabel: z.string().trim().max(80).nullable().optional().default(null),
  providerScoreRaw: z.string().trim().max(40).nullable().optional().default(null),
  providerRatingRaw: z.string().trim().max(80).nullable().optional().default(null),
  availableCreditLines: z.number().min(0).optional().default(0),
  obligations: z.array(ingestedObligationSchema).max(200),
});

export const structuredIngestionPayloadSchema = z.object({
  dni: dniSchema,
  holderFullName: z.string().trim().min(3).max(150).optional(),
  sbsCode: z.string().trim().max(40).nullable().optional(),
  sources: z
    .array(structuredReportSourceSchema)
    .min(1, "Debe incluir al menos una fuente de reporte.")
    .max(6),
});

export const revokeConsentSchema = z.object({
  consentId: z.string().uuid("Identificador de consentimiento inválido."),
  reason: z
    .string()
    .trim()
    .min(3, "Indica el motivo de revocación.")
    .max(250, "El motivo supera el límite permitido."),
});

export type GrantConsentInput = z.infer<typeof grantConsentSchema>;
export type ExecuteCreditQueryInput = z.infer<typeof executeCreditQuerySchema>;
export type StructuredIngestionPayload = z.infer<
  typeof structuredIngestionPayloadSchema
>;
