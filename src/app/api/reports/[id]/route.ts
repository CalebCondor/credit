import { NextResponse, type NextRequest } from "next/server";
import { getVisitorContext } from "@/lib/visitor";
import { getReportDashboardBundle } from "@/services/credit-query.service";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const visitor = await getVisitorContext();
  const { id } = await context.params;
  const bundle = await getReportDashboardBundle({
    reportId: id,
    requesterHash: visitor.requesterHash,
  });

  if (!bundle) {
    return NextResponse.json(
      { error: "Informe crediticio no encontrado." },
      { status: 404 }
    );
  }

  return NextResponse.json(bundle);
}
