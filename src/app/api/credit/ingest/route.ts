import { NextResponse, type NextRequest } from "next/server";
import { ensureVisitorContext } from "@/lib/visitor";
import {
  dniSchema,
  grantConsentSchema,
  periodSchema,
} from "@/schemas/credit.schema";
import {
  CreditServiceError,
  grantTitularConsent,
  ingestTitularOfficialReport,
} from "@/services/credit-query.service";

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024; // 8 MB

export async function POST(request: NextRequest) {
  const contentType = request.headers.get("content-type") ?? "";
  const visitor = await ensureVisitorContext();

  try {
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const dni = String(formData.get("dni") ?? "");
      const holderFullName = String(formData.get("holderFullName") ?? "");
      const acceptedTerms = formData.get("acceptedTerms") === "true";
      let consentId = String(formData.get("consentId") ?? "").trim();
      const reportPeriodRaw = String(formData.get("reportPeriod") ?? "").trim();
      const file = formData.get("file");

      const dniCheck = dniSchema.safeParse(dni);
      if (!dniCheck.success) {
        return NextResponse.json(
          { error: dniCheck.error.issues[0]?.message ?? "DNI inválido." },
          { status: 400 }
        );
      }

      if (!consentId) {
        const consentCheck = grantConsentSchema.safeParse({
          dni: dniCheck.data,
          holderFullName,
          scope: ["SBS_OFFICIAL"],
          acceptedTerms,
        });
        if (!consentCheck.success) {
          return NextResponse.json(
            {
              error:
                consentCheck.error.issues[0]?.message ??
                "Debes aceptar la autorización del titular (Ley N.° 29733).",
            },
            { status: 403 }
          );
        }
        const granted = await grantTitularConsent(visitor, consentCheck.data);
        consentId = granted.consent.id;
      }

      if (!(file instanceof File)) {
        return NextResponse.json(
          {
            error:
              "Debes adjuntar el archivo del reporte oficial (PDF o JSON).",
          },
          { status: 400 }
        );
      }

      if (file.size > MAX_UPLOAD_BYTES) {
        return NextResponse.json(
          { error: "El archivo supera el límite máximo permitido de 8 MB." },
          { status: 413 }
        );
      }

      const periodCheck = reportPeriodRaw
        ? periodSchema.safeParse(reportPeriodRaw)
        : null;
      if (periodCheck && !periodCheck.success) {
        return NextResponse.json(
          { error: periodCheck.error.issues[0]?.message },
          { status: 400 }
        );
      }

      const isPdf =
        file.type === "application/pdf" ||
        file.name.toLowerCase().endsWith(".pdf");
      const isJson =
        file.type === "application/json" ||
        file.name.toLowerCase().endsWith(".json");

      if (!isPdf && !isJson) {
        return NextResponse.json(
          {
            error:
              "Formato no soportado. Carga el PDF oficial del Reporte de Deudas SBS o un archivo JSON estructurado.",
          },
          { status: 400 }
        );
      }

      if (isPdf) {
        const buffer = new Uint8Array(await file.arrayBuffer());
        const result = await ingestTitularOfficialReport({
          visitor,
          dni: dniCheck.data,
          consentId,
          reportPeriod: periodCheck?.data,
          mode: "SBS_PDF",
          pdfBuffer: buffer,
        });
        return NextResponse.json(result, { status: 201 });
      }

      const text = await file.text();
      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(text);
      } catch {
        return NextResponse.json(
          { error: "El archivo JSON no tiene una sintaxis válida." },
          { status: 400 }
        );
      }

      const result = await ingestTitularOfficialReport({
        visitor,
        dni: dniCheck.data,
        consentId,
        reportPeriod: periodCheck?.data,
        mode: "STRUCTURED_JSON",
        jsonPayload: parsedJson,
      });
      return NextResponse.json(result, { status: 201 });
    }

    const body = (await request.json()) as {
      dni?: string;
      consentId?: string;
      acceptedTerms?: boolean;
      reportPeriod?: string;
      payload?: unknown;
    };

    const dniCheck = dniSchema.safeParse(body.dni ?? "");
    if (!dniCheck.success) {
      return NextResponse.json(
        { error: dniCheck.error.issues[0]?.message ?? "DNI inválido." },
        { status: 400 }
      );
    }

    let consentId = body.consentId ?? "";
    if (!consentId) {
      const consentCheck = grantConsentSchema.safeParse({
        dni: dniCheck.data,
        scope: ["SBS_OFFICIAL"],
        acceptedTerms: body.acceptedTerms,
      });
      if (!consentCheck.success) {
        return NextResponse.json(
          { error: "Se requiere consentimiento expreso del titular (Ley N.° 29733)." },
          { status: 403 }
        );
      }
      const granted = await grantTitularConsent(visitor, consentCheck.data);
      consentId = granted.consent.id;
    }

    const result = await ingestTitularOfficialReport({
      visitor,
      dni: dniCheck.data,
      consentId,
      reportPeriod: body.reportPeriod,
      mode: "STRUCTURED_JSON",
      jsonPayload: body.payload,
    });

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
            : "Error procesando el reporte aportado por el titular.",
      },
      { status: 400 }
    );
  }
}
