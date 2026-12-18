import { NextResponse } from "next/server";
import { authenticate } from "@/lib/api-auth";
import { recordActivity } from "@/lib/audit";
import { getRequestNames } from "@/lib/care-requests";
import { markPrinted } from "@/lib/printed";

const MAX_REQUESTS = 200;

// Body: { ids: string[] }. Marks those requests as printed now, by the caller
// (the app calls this when it prints a selection). Unknown ids are skipped.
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
      { error: `At most ${MAX_REQUESTS} requests can be marked at once` },
      { status: 400 },
    );
  }

  const names = await getRequestNames(ids as string[]);
  const known = (ids as string[]).filter((id) => names.has(id));
  const printed = known.length ? await markPrinted(known, caller.email) : [];
  await recordActivity(
    ...printed.map(({ id }) => ({
      actor: caller.email,
      action: "printed" as const,
      requestId: id,
      details: { requestName: names.get(id) ?? "", via: "print" as const },
    })),
  );
  return NextResponse.json(
    { printed: printed.map(({ id, info }) => ({ id, ...info })) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
