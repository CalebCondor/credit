import "server-only";
import { z } from "zod";
import { serverEnv } from "@/lib/env";
import type { ProviderMetadata, ProviderSnapshotResult } from "@/types/credit";
import {
  buildUnconfiguredSnapshot,
  fetchJsonWithTimeout,
  normalizeObligationStatus,
  normalizeSbsClassification,
  type CreditProviderAdapter,
  type ProviderFetchContext,
} from "./base.adapter";

const equifaxResponseSchema = z.object({
  holderFullName: z.string().optional(),
  score: z.union([z.number(), z.string()]).optional(),
  riskSemaphore: z.string().optional(),
  reportPeriod: z.string().optional(),
  updatedAt: z.string().optional(),
  availableCreditLines: z.number().min(0).optional().default(0),
  obligations: z
    .array(
      z.object({
        entityName: z.string(),
        creditType: z.string().default("Crédito Reportado"),
        currency: z.enum(["PEN", "USD"]).default("PEN"),
        originalAmount: z.number().nullable().optional(),
        currentBalance: z.number().min(0),
        overdueAmount: z.number().min(0).optional().default(0),
        monthlyInstallment: z.number().nullable().optional(),
        status: z.string().optional(),
        contractedAt: z.string().nullable().optional(),
        dueAt: z.string().nullable().optional(),
        daysOverdue: z.number().int().min(0).optional().default(0),
        sbsClassification: z.union([z.string(), z.number()]).optional(),
        equifaxRating: z.string().optional(),
        accountReference: z.string().nullable().optional(),
      })
    )
    .default([]),
});

export class EquifaxInfocorpAdapter implements CreditProviderAdapter {
  readonly code = "EQUIFAX_INFOCORP" as const;

  isConfigured(): boolean {
    const cfg = serverEnv.providers.equifax;
    return Boolean(cfg.baseUrl && cfg.clientId && cfg.clientSecret);
  }

  getMetadata(): ProviderMetadata {
    return {
      code: this.code,
      name: "Equifax / Infocorp Perú (InterConnect B2B)",
      shortName: "Equifax / Infocorp",
      category: "CEPIR_PRIVATE",
      dataOrigin: "PRIVATE",
      configured: this.isConfigured(),
      accessModel: "convenio comercial B2B con Equifax Perú (RUC activo y credenciales InterConnect)",
      legalBasis: "Ley N.° 27489 (CEPIR) y Ley N.° 29733",
      requiredEnvVars: [
        "EQUIFAX_API_BASE_URL",
        "EQUIFAX_CLIENT_ID",
        "EQUIFAX_CLIENT_SECRET",
      ],
      notes:
        "Entrega score predictivo Infocorp (1–999), semáforo de riesgo, deuda SBS consolidada y deuda comercial/servicios.",
    };
  }

  async fetchByDni(ctx: ProviderFetchContext): Promise<ProviderSnapshotResult> {
    const meta = this.getMetadata();
    if (!this.isConfigured()) {
      return buildUnconfiguredSnapshot(meta, ctx.reportPeriod);
    }

    const cfg = serverEnv.providers.equifax;
    try {
      const endpoint = `${cfg.baseUrl!.replace(/\/$/, "")}/v1/credit-reports`;
      const basicAuth = Buffer.from(
        `${cfg.clientId!}:${cfg.clientSecret!}`
      ).toString("base64");

      const response = await fetchJsonWithTimeout(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Basic ${basicAuth}`,
          "X-Consent-Reference": ctx.consentId,
        },
        body: JSON.stringify({
          documentType: "DNI",
          documentNumber: ctx.dni,
          productCode: cfg.productCode,
          period: ctx.reportPeriod,
        }),
      });

      if (!response.ok) {
        return {
          providerCode: this.code,
          providerName: meta.name,
          dataOrigin: "PRIVATE",
          status:
            response.status === 401 || response.status === 403
              ? "UNAUTHORIZED"
              : "ERROR",
          reportPeriod: ctx.reportPeriod,
          sourceUpdatedAt: null,
          providerScaleLabel: "Score Infocorp (1–999)",
          providerScoreRaw: null,
          providerRatingRaw: null,
          availableCreditLines: 0,
          obligations: [],
          errorMessage: `Equifax/Infocorp respondió con HTTP ${response.status}.`,
        };
      }

      const parsed = equifaxResponseSchema.safeParse(response.data);
      if (!parsed.success) {
        return {
          providerCode: this.code,
          providerName: meta.name,
          dataOrigin: "PRIVATE",
          status: "ERROR",
          reportPeriod: ctx.reportPeriod,
          sourceUpdatedAt: null,
          providerScaleLabel: "Score Infocorp (1–999)",
          providerScoreRaw: null,
          providerRatingRaw: null,
          availableCreditLines: 0,
          obligations: [],
          errorMessage:
            "La respuesta de Equifax/Infocorp no coincide con el esquema esperado.",
        };
      }

      const payload = parsed.data;
      return {
        providerCode: this.code,
        providerName: meta.name,
        dataOrigin: "PRIVATE",
        status: payload.obligations.length > 0 ? "SUCCESS" : "NO_DATA",
        reportPeriod: payload.reportPeriod ?? ctx.reportPeriod,
        sourceUpdatedAt: payload.updatedAt ?? new Date().toISOString(),
        providerScaleLabel: "Score Infocorp (1–999)",
        providerScoreRaw:
          payload.score !== undefined ? String(payload.score) : null,
        providerRatingRaw: payload.riskSemaphore ?? null,
        holderFullName: payload.holderFullName ?? null,
        availableCreditLines: payload.availableCreditLines,
        obligations: payload.obligations.map((o) => ({
          entityName: o.entityName,
          creditType: o.creditType,
          currency: o.currency,
          originalAmount: o.originalAmount ?? null,
          currentBalance: o.currentBalance,
          overdueAmount: o.overdueAmount,
          monthlyInstallment: o.monthlyInstallment ?? null,
          status: normalizeObligationStatus(o.status, o.daysOverdue),
          contractedAt: o.contractedAt ?? null,
          dueAt: o.dueAt ?? null,
          daysOverdue: o.daysOverdue,
          sbsClassification: normalizeSbsClassification(o.sbsClassification),
          providerRatingRaw: o.equifaxRating ?? payload.riskSemaphore ?? null,
          providerScaleRaw: "Equifax / Infocorp",
          accountReference: o.accountReference ?? null,
        })),
        rawPayload: response.data as Record<string, unknown>,
      };
    } catch (error) {
      return {
        providerCode: this.code,
        providerName: meta.name,
        dataOrigin: "PRIVATE",
        status: "ERROR",
        reportPeriod: ctx.reportPeriod,
        sourceUpdatedAt: null,
        providerScaleLabel: "Score Infocorp (1–999)",
        providerScoreRaw: null,
        providerRatingRaw: null,
        availableCreditLines: 0,
        obligations: [],
        errorMessage:
          error instanceof Error
            ? error.message
            : "Error de red al consultar Equifax/Infocorp.",
      };
    }
  }
}
