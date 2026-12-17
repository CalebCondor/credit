import { NextResponse, type NextRequest } from "next/server";
import { getVisitorContext } from "@/lib/visitor";
import { getPersonalDashboardData } from "@/services/personal-credit.service";

export async function GET(request: NextRequest) {
  const visitor = await getVisitorContext();
  const subjectId = request.nextUrl.searchParams.get("subjectId") ?? undefined;

  const data = await getPersonalDashboardData({
    requesterHash: visitor.requesterHash,
    subjectId,
  });

  return NextResponse.json(data);
}
