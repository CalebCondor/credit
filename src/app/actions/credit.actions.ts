"use server";

import { revalidatePath } from "next/cache";
import { ensureVisitorContext } from "@/lib/visitor";
import { revokeConsentSchema } from "@/schemas/credit.schema";
import {
  removePersonalDocument,
  revokePersonalConsent,
} from "@/services/personal-credit.service";

export async function deleteDocumentAction(formData: FormData) {
  const documentId = String(formData.get("documentId") ?? "").trim();
  if (!documentId) return;

  const visitor = await ensureVisitorContext();
  await removePersonalDocument(visitor, documentId);
  revalidatePath("/dashboard");
  revalidatePath("/documentos");
  revalidatePath("/auditoria");
}

export async function revokeConsentAction(formData: FormData) {
  const parsed = revokeConsentSchema.safeParse({
    consentId: formData.get("consentId"),
    reason:
      formData.get("reason") || "Revocación ARCO solicitada por el titular",
  });
  if (!parsed.success) return;

  const visitor = await ensureVisitorContext();
  await revokePersonalConsent(visitor, parsed.data);
  revalidatePath("/auditoria");
}
