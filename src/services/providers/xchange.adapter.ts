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

const xchangeResponseSchema = z.object({
  holderFullName: z.string().optional(),
  reportPeriod: z.string().optional(),
  updatedAt: z.string().optional(),
  protestsAndArrears: z
    .array(
      z.object({
        creditorName: z.string(),
        documentType: z.string().default("Protesto / Mora Comercial"),
        currency: z.enum(["PEN", "USD"]).default("PEN"),
        amount: z.number().min(0),
        status: z.string().optional(),
        protestDate: z.string().nullable().optional(),
        dueDate: z.string().nullable().optional(),
        daysOverdue: z.number().int().min(0).optional().default(0),
      })
    )
    .default([]),
});

export class XchangeCclAdapter implements CreditProviderAdapter {
  readonly code = "XCHANGE_CCL" as const;

  isConfigured(): boolean {
    const cfg = serverEnv.providers.xchange;
    return Boolean(cfg.baseUrl && cfg.apiKey);
  }

  getMetadata(): ProviderMetadata {
    return {
      code: this.code,
      name: "Xchange Perú / CCL (RNPM – Protestos y Moras)",
      shortName: "Xchange / CCL",
      category: "CEPIR_PRIVATE",
      dataOrigin: "PRIVATE",
      configured: this.isConfigured(),
      accessModel:
        "convenio empresarial con Xchange Perú / Registro Nacional de Protestos y Moras (CCL)",
      legalBasis: "Ley de Títulos Valores, Ley N.° 27489 y Ley N.° 29733",
      requiredEnvVars: ["XCHANGE_API_BASE_URL", "XCHANGE_API_KEY"],
      notes:
        "Reporta títulos valores protestados (letras, pagarés, facturas negociables, cheques) y moras comerciales.",
    };
  }

  async fetchByDni(ctx: ProviderFetchContext): Promise<ProviderSnapshotResult> {
    const meta = this.getMetadata();
    if (!this.isConfigured()) {
      return buildUnconfiguredSnapshot(meta, ctx.reportPeriod);
    }

    const cfg = serverEnv.providers.xchange;
    try {
      const endpoint = `${cfg.baseUrl!.replace(/\/$/, "")}/v1/protests/dni/${ctx.dni}`;
      const response = await fetchJsonWithTimeout(endpoint, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${cfg.apiKey!}`,
          "X-Consent-Id": ctx.consentId,
        },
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
          providerScaleLabel: "Registro RNPM / Xchange",
          providerScoreRaw: null,
          providerRatingRaw: null,
          availableCreditLines: 0,
          obligations: [],
          errorMessage: `Xchange/CCL respondió con HTTP ${response.status}.`,
        };
      }

      const parsed = xchangeResponseSchema.safeParse(response.data);
      if (!parsed.success) {
        return {
          providerCode: this.code,
          providerName: meta.name,
          dataOrigin: "PRIVATE",
          status: "ERROR",
          reportPeriod: ctx.reportPeriod,
          sourceUpdatedAt: null,
          providerScaleLabel: "Registro RNPM / Xchange",
          providerScoreRaw: null,
          providerRatingRaw: null,
          availableCreditLines: 0,
          obligations: [],
          errorMessage:
            "La respuesta de Xchange/CCL no coincide con el esquema esperado.",
        };
      }

      const payload = parsed.data;
      return {
        providerCode: this.code,
        providerName: meta.name,
        dataOrigin: "PRIVATE",
        status: payload.protestsAndArrears.length > 0 ? "SUCCESS" : "NO_DATA",
        reportPeriod: payload.reportPeriod ?? ctx.reportPeriod,
        sourceUpdatedAt: payload.updatedAt ?? new Date().toISOString(),
        providerScaleLabel: "Registro RNPM / Xchange",
        providerScoreRaw: null,
        providerRatingRaw:
          payload.protestsAndArrears.length > 0
            ? `${payload.protestsAndArrears.length} registro(s) RNPM`
            : "Sin protestos",
        holderFullName: payload.holderFullName ?? null,
        availableCreditLines: 0,
        obligations: payload.protestsAndArrears.map((item) => ({
          entityName: item.creditorName,
          creditType: item.documentType,
          currency: item.currency,
          originalAmount: item.amount,
          currentBalance: item.amount,
          overdueAmount: item.amount,
          monthlyInstallment: null,
          status: normalizeObligationStatus(item.status ?? "VENCIDO", item.daysOverdue),
          contractedAt: item.protestDate ?? null,
          dueAt: item.dueDate ?? null,
          daysOverdue: item.daysOverdue,
          sbsClassification: normalizeSbsClassification(
            item.daysOverdue > 120
              ? "PERDIDA"
              : item.daysOverdue > 60
                ? "DUDOSO"
                : item.daysOverdue > 30
                  ? "DEFICIENTE"
                  : item.daysOverdue > 8
                    ? "CPP"
                    : "NORMAL"
          ),
          providerRatingRaw: "RNPM Protesto/Mora",
          providerScaleRaw: "CCL / Xchange",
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
        providerScaleLabel: "Registro RNPM / Xchange",
        providerScoreRaw: null,
        providerRatingRaw: null,
        availableCreditLines: 0,
        obligations: [],
        errorMessage:
          error instanceof Error
            ? error.message
            : "Error de conexión con Xchange/CCL.",
      };
    }
  }
}
