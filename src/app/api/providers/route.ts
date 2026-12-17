import { NextResponse } from "next/server";
import { listProviderStatuses } from "@/services/providers/registry";

export async function GET() {
  return NextResponse.json({
    providers: listProviderStatuses(),
  });
}
