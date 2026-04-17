import { NextResponse } from "next/server";
import { authenticate } from "@/lib/api-auth";
import { listCareRequests } from "@/lib/care-requests";

export async function GET(request: Request) {
  const caller = await authenticate(request);
  if (caller instanceof Response) return caller;

  const requests = await listCareRequests();
  return NextResponse.json({ requests }, { headers: { "Cache-Control": "no-store" } });
}
