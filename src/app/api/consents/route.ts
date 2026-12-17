import { NextResponse, type NextRequest } from "next/server";
import { ensureVisitorContext, getVisitorContext } from "@/lib/visitor";
import { listConsentsForRequester } from "@/repositories/subjects-consents.repository";
import { grantConsentSchema } from "@/schemas/credit.schema";
import { grantPersonalConsent } from "@/services/personal-credit.service";

export async function GET() {
  const visitor = await getVisitorContext();
  const consents = await listConsentsForRequester(visitor.requesterHash);
  return NextResponse.json({ consents });
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Cuerpo JSON inválido." },
      { status: 400 }
    );
  }

  const parsed = grantConsentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Validación fallida.",
        issues: parsed.error.issues,
      },
      { status: 400 }
    );
  }

  try {
    const visitor = await ensureVisitorContext();
    const result = await grantPersonalConsent(visitor, parsed.data);
    return NextResponse.json(
      {
        consentId: result.consent.id,
        expiresAt: result.consent.expiresAt,
        dniMasked: result.subject.dniMasked,
      },
      { status: 201 }
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Error registrando consentimiento.",
      },
      { status: 500 }
    );
  }
}
