import { NextResponse } from "next/server";
import { checkDatabaseHealth } from "@/lib/db";

export async function GET() {
  const db = await checkDatabaseHealth();
  return NextResponse.json(
    {
      status: db.connected && db.migrated ? "ok" : "setup_required",
      mode: "PERSONAL_DOCUMENT_CONSOLIDATION",
      database: db,
      timestamp: new Date().toISOString(),
    },
    { status: 200 }
  );
}
