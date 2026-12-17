import { NextResponse } from "next/server";
import { getVisitorContext } from "@/lib/visitor";
import { listDocumentsForRequester } from "@/repositories/documents.repository";

export async function GET() {
  const visitor = await getVisitorContext();
  const documents = await listDocumentsForRequester(visitor.requesterHash);
  return NextResponse.json({ documents });
}
