import { NextResponse, type NextRequest } from "next/server";
import { ensureVisitorContext } from "@/lib/visitor";
import {
  dniSchema,
  documentSourceTypeSchema,
  manualDocumentImportSchema,
  periodSchema,
} from "@/schemas/credit.schema";
import {
  importPersonalCopiedText,
  importPersonalDocumentFile,
  importPersonalManualDocument,
  PersonalCreditError,
} from "@/services/personal-credit.service";

const MAX_UPLOAD_BYTES = 12 * 1024 * 1024; // 12 MB
const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
]);

export async function POST(request: NextRequest) {
  const contentType = request.headers.get("content-type") ?? "";
  const visitor = await ensureVisitorContext();

  try {
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const dni = String(formData.get("dni") ?? "");
      const holderFullName = String(formData.get("holderFullName") ?? "");
      const acceptedTerms = formData.get("acceptedTerms") === "true";
      const reportPeriodRaw = String(formData.get("reportPeriod") ?? "").trim();
      const sourceOverrideRaw = String(
        formData.get("sourceOverride") ?? ""
      ).trim();
      const file = formData.get("file");

      if (!acceptedTerms) {
        return NextResponse.json(
          {
            error:
              "Debes confirmar que eres el titular del DNI y autorizar el procesamiento (Ley N.° 29733).",
          },
          { status: 403 }
        );
      }

      const dniCheck = dniSchema.safeParse(dni);
      if (!dniCheck.success) {
        return NextResponse.json(
          { error: dniCheck.error.issues[0]?.message ?? "DNI inválido." },
          { status: 400 }
        );
      }

      if (!(file instanceof File)) {
        return NextResponse.json(
          { error: "Adjunta un archivo PDF o imagen (PNG, JPG, WEBP)." },
          { status: 400 }
        );
      }

      if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) {
        return NextResponse.json(
          { error: "El archivo debe pesar entre 1 byte y 12 MB." },
          { status: 413 }
        );
      }

      const ext = file.name.toLowerCase();
      const isAllowedExt =
        ext.endsWith(".pdf") ||
        ext.endsWith(".png") ||
        ext.endsWith(".jpg") ||
        ext.endsWith(".jpeg") ||
        ext.endsWith(".webp");

      if (!ALLOWED_MIME_TYPES.has(file.type) && !isAllowedExt) {
        return NextResponse.json(
          {
            error:
              "Formato no soportado. Sube archivos PDF o imágenes PNG, JPG o WEBP.",
          },
          { status: 400 }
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

      const sourceCheck =
        sourceOverrideRaw && sourceOverrideRaw !== "AUTO"
          ? documentSourceTypeSchema.safeParse(sourceOverrideRaw)
          : null;
      if (sourceCheck && !sourceCheck.success) {
        return NextResponse.json(
          { error: "Tipo de fuente seleccionado inválido." },
          { status: 400 }
        );
      }

      const buffer = new Uint8Array(await file.arrayBuffer());
      const result = await importPersonalDocumentFile({
        visitor,
        dni: dniCheck.data,
        holderFullName,
        reportPeriod: periodCheck?.data,
        sourceOverride: sourceCheck?.data ?? null,
        fileName: file.name,
        mimeType: file.type || (ext.endsWith(".pdf") ? "application/pdf" : "image/png"),
        buffer,
      });

      return NextResponse.json(result, { status: 201 });
    }

    const body = (await request.json()) as {
      mode?: "COPIED_TEXT" | "MANUAL_FORM";
      dni?: string;
      holderFullName?: string;
      acceptedTerms?: boolean;
      reportPeriod?: string;
      sourceOverride?: string;
      text?: string;
    };

    if (body.mode === "COPIED_TEXT") {
      if (!body.acceptedTerms) {
        return NextResponse.json(
          { error: "Debes confirmar la autorización del titular (Ley N.° 29733)." },
          { status: 403 }
        );
      }
      const dniCheck = dniSchema.safeParse(body.dni ?? "");
      if (!dniCheck.success) {
        return NextResponse.json(
          { error: dniCheck.error.issues[0]?.message ?? "DNI inválido." },
          { status: 400 }
        );
      }
      const sourceCheck =
        body.sourceOverride && body.sourceOverride !== "AUTO"
          ? documentSourceTypeSchema.safeParse(body.sourceOverride)
          : null;

      const result = await importPersonalCopiedText({
        visitor,
        dni: dniCheck.data,
        holderFullName: body.holderFullName,
        reportPeriod: body.reportPeriod,
        sourceOverride: sourceCheck?.success ? sourceCheck.data : null,
        text: body.text ?? "",
      });
      return NextResponse.json(result, { status: 201 });
    }

    const parsedManual = manualDocumentImportSchema.safeParse(body);
    if (!parsedManual.success) {
      return NextResponse.json(
        {
          error:
            parsedManual.error.issues[0]?.message ??
            "Datos del registro manual inválidos.",
          issues: parsedManual.error.issues,
        },
        { status: 400 }
      );
    }

    const result = await importPersonalManualDocument(visitor, parsedManual.data);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    if (error instanceof PersonalCreditError) {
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
            : "Error procesando el documento importado.",
      },
      { status: 400 }
    );
  }
}
