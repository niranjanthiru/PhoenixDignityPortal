import { NextResponse } from "next/server";
import { authenticate } from "@/lib/api-auth";
import { getCareRequests } from "@/lib/care-requests";

const MAX_REQUESTS = 200;

// Body: { ids: string[] }. Returns those requests with every answered question,
// in the same order (unknown ids are skipped), e.g. for printing a selection.
export async function POST(request: Request) {
  const caller = await authenticate(request);
  if (caller instanceof Response) return caller;

  const body = await request.json().catch(() => null);
  const ids: unknown = body?.ids;
  if (!Array.isArray(ids) || ids.length === 0 || !ids.every((id) => typeof id === "string")) {
    return NextResponse.json({ error: "ids must be a list of request ids" }, { status: 400 });
  }
  if (ids.length > MAX_REQUESTS) {
    return NextResponse.json(
      { error: `At most ${MAX_REQUESTS} requests can be fetched at once` },
      { status: 400 },
    );
  }

  return NextResponse.json(
    { requests: await getCareRequests(ids as string[]) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
