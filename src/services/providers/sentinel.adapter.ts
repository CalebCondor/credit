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

const sentinelResponseSchema = z.object({
  holderFullName: z.string().optional(),
  score: z.union([z.number(), z.string()]).optional(),
  semaphore: z.string().optional(),
  reportPeriod: z.string().optional(),
  updatedAt: z.string().optional(),
  availableCreditLines: z.number().min(0).optional().default(0),
  obligations: z
    .array(
      z.object({
        entityName: z.string(),
        creditType: z.string().default("Obligación Reportada"),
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
        sentinelBadge: z.string().optional(),
        accountReference: z.string().nullable().optional(),
      })
    )
    .default([]),
});

export class SentinelExperianAdapter implements CreditProviderAdapter {
  readonly code = "SENTINEL_EXPERIAN" as const;

  isConfigured(): boolean {
    const cfg = serverEnv.providers.sentinel;
    return Boolean(cfg.baseUrl && cfg.apiKey && cfg.clientCode);
  }

  getMetadata(): ProviderMetadata {
    return {
      code: this.code,
      name: "Sentinel / Experian Perú (Sabio Empresarial)",
      shortName: "Sentinel / Experian",
      category: "CEPIR_PRIVATE",
      dataOrigin: "PRIVATE",
      configured: this.isConfigured(),
      accessModel:
        "convenio B2B con Experian Perú (Sabio Empresarial / Financiero REST)",
      legalBasis: "Ley N.° 27489 (CEPIR) y Ley N.° 29733",
      requiredEnvVars: [
        "SENTINEL_API_BASE_URL",
        "SENTINEL_API_KEY",
        "SENTINEL_CLIENT_CODE",
      ],
      notes:
        "Consolida semáforo Sentinel, deuda SBS, tributaria (SUNAT), laboral, protestos y telecomunicaciones.",
    };
  }

  async fetchByDni(ctx: ProviderFetchContext): Promise<ProviderSnapshotResult> {
    const meta = this.getMetadata();
    if (!this.isConfigured()) {
      return buildUnconfiguredSnapshot(meta, ctx.reportPeriod);
    }

    const cfg = serverEnv.providers.sentinel;
    try {
      const endpoint = `${cfg.baseUrl!.replace(/\/$/, "")}/v1/reports/dni`;
      const response = await fetchJsonWithTimeout(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Api-Key": cfg.apiKey!,
          "X-Client-Code": cfg.clientCode!,
          "X-Consent-Id": ctx.consentId,
        },
        body: JSON.stringify({
          dni: ctx.dni,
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
          providerScaleLabel: "Semáforo y Score Sentinel",
          providerScoreRaw: null,
          providerRatingRaw: null,
          availableCreditLines: 0,
          obligations: [],
          errorMessage: `Sentinel/Experian respondió con HTTP ${response.status}.`,
        };
      }

      const parsed = sentinelResponseSchema.safeParse(response.data);
      if (!parsed.success) {
        return {
          providerCode: this.code,
          providerName: meta.name,
          dataOrigin: "PRIVATE",
          status: "ERROR",
          reportPeriod: ctx.reportPeriod,
          sourceUpdatedAt: null,
          providerScaleLabel: "Semáforo y Score Sentinel",
          providerScoreRaw: null,
          providerRatingRaw: null,
          availableCreditLines: 0,
          obligations: [],
          errorMessage:
            "La respuesta de Sentinel/Experian no cumple el esquema esperado.",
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
        providerScaleLabel: "Semáforo y Score Sentinel",
        providerScoreRaw:
          payload.score !== undefined ? String(payload.score) : null,
        providerRatingRaw: payload.semaphore ?? null,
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
          providerRatingRaw: o.sentinelBadge ?? payload.semaphore ?? null,
          providerScaleRaw: "Sentinel / Experian",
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
        providerScaleLabel: "Semáforo y Score Sentinel",
        providerScoreRaw: null,
        providerRatingRaw: null,
        availableCreditLines: 0,
        obligations: [],
        errorMessage:
          error instanceof Error
            ? error.message
            : "Error de conexión con Sentinel/Experian.",
      };
    }
  }
}
