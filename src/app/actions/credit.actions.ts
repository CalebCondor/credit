"use server";

import { revalidatePath } from "next/cache";
import { DatabaseNotConfiguredError } from "@/lib/db";
import { ensureVisitorContext } from "@/lib/visitor";
import {
  executeCreditQuerySchema,
  grantConsentSchema,
  revokeConsentSchema,
} from "@/schemas/credit.schema";
import {
  CreditServiceError,
  executeAuthorizedCreditQuery,
  grantTitularConsent,
  revokeTitularConsent,
} from "@/services/credit-query.service";

export async function grantConsentAction(payload: {
  dni: string;
  holderFullName?: string;
  purpose?: string;
  scope: string[];
  acceptedTerms: boolean;
}) {
  const parsed = grantConsentSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false as const,
      error:
        parsed.error.issues[0]?.message ?? "Datos de consentimiento inválidos.",
    };
  }

  try {
    const visitor = await ensureVisitorContext();
    const result = await grantTitularConsent(visitor, parsed.data);
    revalidatePath("/auditoria");
    return {
      ok: true as const,
      consentId: result.consent.id,
      expiresAt: result.consent.expiresAt,
      dniMasked: result.subject.dniMasked,
    };
  } catch (error) {
    if (error instanceof DatabaseNotConfiguredError) {
      return { ok: false as const, error: error.message };
    }
    return {
      ok: false as const,
      error:
        error instanceof Error
          ? error.message
          : "No se pudo registrar el consentimiento.",
    };
  }
}

/**
 * Flujo directo en un solo paso: valida DNI + registra consentimiento Ley 29733
 * + ejecuta la consulta a las fuentes autorizadas sin requerir inicio de sesión.
 */
export async function directConsultDniAction(payload: {
  dni: string;
  holderFullName?: string;
  reportPeriod?: string;
  providers: string[];
  acceptedTerms: boolean;
}) {
  const consentParsed = grantConsentSchema.safeParse({
    dni: payload.dni,
    holderFullName: payload.holderFullName ?? "",
    scope: payload.providers,
    acceptedTerms: payload.acceptedTerms,
  });

  if (!consentParsed.success) {
    return {
      ok: false as const,
      error:
        consentParsed.error.issues[0]?.message ??
        "Verifica tu DNI y la autorización del titular.",
    };
  }

  try {
    const visitor = await ensureVisitorContext();
    const { consent } = await grantTitularConsent(visitor, consentParsed.data);

    const queryParsed = executeCreditQuerySchema.safeParse({
      dni: consentParsed.data.dni,
      consentId: consent.id,
      reportPeriod: payload.reportPeriod,
      providers: consentParsed.data.scope,
    });

    if (!queryParsed.success) {
      return {
        ok: false as const,
        error:
          queryParsed.error.issues[0]?.message ??
          "Parámetros de consulta inválidos.",
      };
    }

    const result = await executeAuthorizedCreditQuery(visitor, queryParsed.data);
    revalidatePath("/dashboard");
    revalidatePath("/historial");
    revalidatePath("/auditoria");

    return {
      ok: true as const,
      consentId: consent.id,
      ...result,
    };
  } catch (error) {
    if (error instanceof DatabaseNotConfiguredError) {
      return { ok: false as const, error: error.message };
    }
    if (error instanceof CreditServiceError) {
      return { ok: false as const, error: error.message, code: error.code };
    }
    return {
      ok: false as const,
      error:
        error instanceof Error
          ? error.message
          : "No se pudo completar la consulta crediticia.",
    };
  }
}

export async function revokeConsentAction(formData: FormData) {
  const parsed = revokeConsentSchema.safeParse({
    consentId: formData.get("consentId"),
    reason:
      formData.get("reason") || "Revocación ARCO solicitada por el titular",
  });
  if (!parsed.success) return;

  const visitor = await ensureVisitorContext();
  await revokeTitularConsent(visitor, parsed.data);
  revalidatePath("/auditoria");
}
