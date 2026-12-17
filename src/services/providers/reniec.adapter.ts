import "server-only";
import { z } from "zod";
import { serverEnv } from "@/lib/env";
import type { ProviderMetadata, ProviderSnapshotResult } from "@/types/credit";
import {
  buildUnconfiguredSnapshot,
  fetchJsonWithTimeout,
  type CreditProviderAdapter,
  type ProviderFetchContext,
} from "./base.adapter";

const reniecResponseSchema = z.object({
  fullName: z.string().optional(),
  nombres: z.string().optional(),
  apellidoPaterno: z.string().optional(),
  apellidoMaterno: z.string().optional(),
});

export class ReniecIdentityAdapter implements CreditProviderAdapter {
  readonly code = "RENIEC_IDENTITY" as const;

  isConfigured(): boolean {
    const cfg = serverEnv.providers.reniec;
    return Boolean(cfg.baseUrl && cfg.apiToken);
  }

  getMetadata(): ProviderMetadata {
    return {
      code: this.code,
      name: "RENIEC / PIDE (Validación de Identidad KYC)",
      shortName: "RENIEC KYC",
      category: "IDENTITY_KYC",
      dataOrigin: "OFFICIAL",
      configured: this.isConfigured(),
      accessModel:
        "Convenio de Suministro de Información RENIEC / PIDE o proveedor KYC autorizado",
      legalBasis: "Ley Orgánica de RENIEC y Ley N.° 29733",
      requiredEnvVars: ["RENIEC_API_BASE_URL", "RENIEC_API_TOKEN"],
      notes:
        "Valida únicamente la identidad del titular del DNI (nombres y apellidos). No retorna deudas ni historial crediticio.",
    };
  }

  async fetchByDni(ctx: ProviderFetchContext): Promise<ProviderSnapshotResult> {
    const meta = this.getMetadata();
    if (!this.isConfigured()) {
      return buildUnconfiguredSnapshot(meta, ctx.reportPeriod);
    }

    const cfg = serverEnv.providers.reniec;
    try {
      const endpoint = `${cfg.baseUrl!.replace(/\/$/, "")}/${ctx.dni}`;
      const response = await fetchJsonWithTimeout(endpoint, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${cfg.apiToken!}`,
          Accept: "application/json",
        },
      });

      if (!response.ok) {
        return {
          providerCode: this.code,
          providerName: meta.name,
          dataOrigin: "OFFICIAL",
          status:
            response.status === 401 || response.status === 403
              ? "UNAUTHORIZED"
              : "ERROR",
          reportPeriod: ctx.reportPeriod,
          sourceUpdatedAt: null,
          providerScaleLabel: "Validación KYC",
          providerScoreRaw: null,
          providerRatingRaw: null,
          availableCreditLines: 0,
          obligations: [],
          errorMessage: `RENIEC/KYC respondió con HTTP ${response.status}.`,
        };
      }

      const parsed = reniecResponseSchema.safeParse(response.data);
      const data = parsed.success ? parsed.data : {};
      const fullName =
        data.fullName ??
        [data.nombres, data.apellidoPaterno, data.apellidoMaterno]
          .filter(Boolean)
          .join(" ")
          .trim();

      return {
        providerCode: this.code,
        providerName: meta.name,
        dataOrigin: "OFFICIAL",
        status: fullName ? "SUCCESS" : "NO_DATA",
        reportPeriod: ctx.reportPeriod,
        sourceUpdatedAt: new Date().toISOString(),
        providerScaleLabel: "Validación KYC",
        providerScoreRaw: null,
        providerRatingRaw: fullName ? "Identidad verificada" : "Sin coincidencia",
        holderFullName: fullName || null,
        availableCreditLines: 0,
        obligations: [],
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
        providerScaleLabel: "Validación KYC",
        providerScoreRaw: null,
        providerRatingRaw: null,
        availableCreditLines: 0,
        obligations: [],
        errorMessage:
          error instanceof Error
            ? error.message
            : "Error al consultar proveedor de identidad RENIEC.",
      };
    }
  }
}
