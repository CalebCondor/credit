import { NextResponse, type NextRequest } from "next/server";
import { ensureVisitorContext } from "@/lib/visitor";
import { executeCreditQuerySchema } from "@/schemas/credit.schema";
import {
  CreditServiceError,
  executeAuthorizedCreditQuery,
} from "@/services/credit-query.service";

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

  const parsed = executeCreditQuerySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Parámetros inválidos.",
        issues: parsed.error.issues,
      },
      { status: 400 }
    );
  }

  try {
    const visitor = await ensureVisitorContext();
    const result = await executeAuthorizedCreditQuery(visitor, parsed.data);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    if (error instanceof CreditServiceError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.statusCode }
      );
    }
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Error ejecutando la consulta crediticia.",
      },
      { status: 500 }
    );
  }
}
