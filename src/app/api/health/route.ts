import { NextResponse } from "next/server";
import { checkDatabaseHealth } from "@/lib/db";
import { listProviderStatuses } from "@/services/providers/registry";

export async function GET() {
  const db = await checkDatabaseHealth();
  const providers = listProviderStatuses().map((p) => ({
    code: p.code,
    name: p.shortName,
    configured: p.configured,
    dataOrigin: p.dataOrigin,
  }));

  return NextResponse.json(
    {
      status: db.connected && db.migrated ? "ok" : "setup_required",
      database: db,
      providers,
      timestamp: new Date().toISOString(),
    },
    { status: 200 }
  );
}
