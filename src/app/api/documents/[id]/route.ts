import { NextResponse, type NextRequest } from "next/server";
import { ensureVisitorContext } from "@/lib/visitor";
import { removePersonalDocument } from "@/services/personal-credit.service";

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const visitor = await ensureVisitorContext();
  const deleted = await removePersonalDocument(visitor, id);

  if (!deleted) {
    return NextResponse.json(
      { error: "Documento no encontrado." },
      { status: 404 }
    );
  }

  return NextResponse.json({ deleted: true });
}
