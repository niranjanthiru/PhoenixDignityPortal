import { NextResponse } from "next/server";
import { authenticate } from "@/lib/api-auth";
import { getCareRequest } from "@/lib/care-requests";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ row: string }> },
) {
  const caller = await authenticate(request);
  if (caller instanceof Response) return caller;

  const row = Number((await params).row);
  const careRequest = Number.isInteger(row) && row >= 2 ? await getCareRequest(row) : null;
  if (!careRequest) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json(careRequest, { headers: { "Cache-Control": "no-store" } });
}
