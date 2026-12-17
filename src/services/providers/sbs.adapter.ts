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

const sbsResponseSchema = z.object({
  holderFullName: z.string().optional(),
  sbsCode: z.string().optional(),
  reportPeriod: z.string().optional(),
  updatedAt: z.string().optional(),
  availableCreditLines: z.number().min(0).optional().default(0),
  obligations: z
    .array(
      z.object({
        entityName: z.string(),
        creditType: z.string().default("Crédito Sistema Financiero"),
        currency: z.enum(["PEN", "USD"]).default("PEN"),
        originalAmount: z.number().nullable().optional(),
        currentBalance: z.number().min(0),
        overdueAmount: z.number().min(0).optional().default(0),
        monthlyInstallment: z.number().nullable().optional(),
        status: z.string().optional(),
        contractedAt: z.string().nullable().optional(),
        dueAt: z.string().nullable().optional(),
        daysOverdue: z.number().int().min(0).optional().default(0),
        classification: z.union([z.string(), z.number()]).optional(),
      })
    )
    .default([]),
});

export class SbsOfficialAdapter implements CreditProviderAdapter {
  readonly code = "SBS_OFFICIAL" as const;

  isConfigured(): boolean {
    const cfg = serverEnv.providers.sbs;
    return Boolean(cfg.baseUrl && cfg.clientId && cfg.clientSecret);
  }

  getMetadata(): ProviderMetadata {
    return {
      code: this.code,
      name: "SBS – Reporte de Deudas / Finanzas Abiertas",
      shortName: "SBS Oficial",
      category: "PUBLIC_REGULATOR",
      dataOrigin: "OFFICIAL",
      configured: this.isConfigured(),
      accessModel:
        "habilitación regulada bajo el Sistema de Finanzas Abiertas (Res. SBS N.° 02519-2026) o carga directa del PDF oficial descargado por el titular",
      legalBasis: "Resolución SBS N.° 11356-2008 y Ley N.° 29733",
      requiredEnvVars: ["SBS_API_BASE_URL", "SBS_CLIENT_ID", "SBS_CLIENT_SECRET"],
      notes:
        "La SBS no expone una API pública abierta para terceros. Este adaptador queda listo para pasarelas autorizadas de Finanzas Abiertas sin realizar scraping.",
    };
  }

  async fetchByDni(ctx: ProviderFetchContext): Promise<ProviderSnapshotResult> {
    const meta = this.getMetadata();
    if (!this.isConfigured()) {
      return buildUnconfiguredSnapshot(meta, ctx.reportPeriod);
    }

    const cfg = serverEnv.providers.sbs;
    try {
      const endpoint = `${cfg.baseUrl!.replace(/\/$/, "")}/v1/debt-reports`;
      const response = await fetchJsonWithTimeout(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Client-Id": cfg.clientId!,
          Authorization: `Bearer ${cfg.clientSecret!}`,
          "X-Consent-Id": ctx.consentId,
        },
        body: JSON.stringify({
          documentType: "DNI",
          documentNumber: ctx.dni,
          reportPeriod: ctx.reportPeriod,
        }),
      });

      if (!response.ok) {
        return {
          providerCode: this.code,
          providerName: meta.name,
          dataOrigin: "OFFICIAL",
          status: response.status === 401 || response.status === 403 ? "UNAUTHORIZED" : "ERROR",
          reportPeriod: ctx.reportPeriod,
          sourceUpdatedAt: null,
          providerScaleLabel: "SBS 0–4 (Res. 11356-2008)",
          providerScoreRaw: null,
          providerRatingRaw: null,
          availableCreditLines: 0,
          obligations: [],
          errorMessage: `SBS respondió con estado HTTP ${response.status}.`,
        };
      }

      const parsed = sbsResponseSchema.safeParse(response.data);
      if (!parsed.success) {
        return {
          providerCode: this.code,
          providerName: meta.name,
          dataOrigin: "OFFICIAL",
          status: "ERROR",
          reportPeriod: ctx.reportPeriod,
          sourceUpdatedAt: null,
          providerScaleLabel: "SBS 0–4 (Res. 11356-2008)",
          providerScoreRaw: null,
          providerRatingRaw: null,
          availableCreditLines: 0,
          obligations: [],
          errorMessage: "La respuesta de SBS no cumple el contrato JSON esperado.",
        };
      }

      const payload = parsed.data;
      return {
        providerCode: this.code,
        providerName: meta.name,
        dataOrigin: "OFFICIAL",
        status: payload.obligations.length > 0 ? "SUCCESS" : "NO_DATA",
        reportPeriod: payload.reportPeriod ?? ctx.reportPeriod,
        sourceUpdatedAt: payload.updatedAt ?? new Date().toISOString(),
        providerScaleLabel: "SBS 0–4 (Res. 11356-2008)",
        providerScoreRaw: null,
        providerRatingRaw: null,
        holderFullName: payload.holderFullName ?? null,
        sbsCode: payload.sbsCode ?? null,
        availableCreditLines: payload.availableCreditLines,
        obligations: payload.obligations.map((o) => {
          const sbsClass = normalizeSbsClassification(o.classification);
          return {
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
            sbsClassification: sbsClass,
            providerRatingRaw:
              o.classification !== undefined ? String(o.classification) : sbsClass,
            providerScaleRaw: "SBS 0–4",
          };
        }),
        rawPayload: response.data as Record<string, unknown>,
      };
    } catch (error) {
      return {
        providerCode: this.code,
        providerName: meta.name,
        dataOrigin: "OFFICIAL",
        status: "ERROR",
        reportPeriod: ctx.reportPeriod,
        sourceUpdatedAt: null,
        providerScaleLabel: "SBS 0–4 (Res. 11356-2008)",
        providerScoreRaw: null,
        providerRatingRaw: null,
        availableCreditLines: 0,
        obligations: [],
        errorMessage:
          error instanceof Error ? error.message : "Error de conexión con SBS.",
      };
    }
  }
}
