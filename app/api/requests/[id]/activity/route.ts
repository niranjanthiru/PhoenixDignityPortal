import { NextResponse } from "next/server";
import { authenticate } from "@/lib/api-auth";
import { listActivity } from "@/lib/audit";

type Context = { params: Promise<{ id: string }> };

const LIMIT = 100;

/** One request's history, newest first (the latest 100 entries). */
export async function GET(request: Request, { params }: Context) {
  const caller = await authenticate(request);
  if (caller instanceof Response) return caller;

  const { id } = await params;
  const page = await listActivity({ requestId: id, limit: LIMIT });
  return NextResponse.json(page, { headers: { "Cache-Control": "no-store" } });
}
