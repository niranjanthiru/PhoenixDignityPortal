import { NextResponse } from "next/server";
import { authenticate } from "@/lib/api-auth";
import { getArchivedRequests, setArchived } from "@/lib/archived";
import { recordActivity } from "@/lib/audit";
import { getRequestNames } from "@/lib/care-requests";

const MAX_REQUESTS = 500;

// Body: { ids: string[], archived: boolean }. Archives those requests (hiding
// them from the main list) or puts them back. Unknown ids are skipped.
export async function POST(request: Request) {
  const caller = await authenticate(request);
  if (caller instanceof Response) return caller;

  const body = await request.json().catch(() => null);
  const ids: unknown = body?.ids;
  if (!Array.isArray(ids) || ids.length === 0 || !ids.every((id) => typeof id === "string")) {
    return NextResponse.json({ error: "ids must be a list of request ids" }, { status: 400 });
  }
  if (ids.length > MAX_REQUESTS) {
    return NextResponse.json({ error: `At most ${MAX_REQUESTS} requests at once` }, { status: 400 });
  }
  const archived: unknown = body.archived;
  if (typeof archived !== "boolean") {
    return NextResponse.json({ error: "archived must be true or false" }, { status: 400 });
  }

  const [names, before] = await Promise.all([getRequestNames(ids as string[]), getArchivedRequests()]);
  const known = (ids as string[]).filter((id) => names.has(id));
  const saved = known.length ? await setArchived(known, archived, caller.email) : [];
  // Only requests whose state actually changed go in the audit log.
  await recordActivity(
    ...known
      .filter((id) => before.has(id) !== archived)
      .map((id) => ({
        actor: caller.email,
        action: archived ? ("archived" as const) : ("unarchived" as const),
        requestId: id,
        details: { requestName: names.get(id) ?? "" },
      })),
  );
  return NextResponse.json(
    { requests: saved.map(({ id, info }) => ({ id, ...info })) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
