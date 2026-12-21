import { NextResponse } from "next/server";
import { authenticate } from "@/lib/api-auth";
import { listActivity, listActors } from "@/lib/audit";
import { isAuditAction } from "@/lib/audit-values";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

const badRequest = (error: string) => NextResponse.json({ error }, { status: 400 });
const isTimestamp = (value: string) => !Number.isNaN(Date.parse(value));

/**
 * The whole audit trail, newest first, for admins. Query parameters (all
 * optional): actor (an email), action (repeatable), requestId, since and until
 * (ISO timestamps; until is exclusive), before (an entry id, for the next
 * page) and limit. Also returns everyone in the log, for the user filter.
 */
export async function GET(request: Request) {
  const caller = await authenticate(request, ["admin"]);
  if (caller instanceof Response) return caller;

  const params = new URL(request.url).searchParams;
  const actions = params.getAll("action");
  if (!actions.every(isAuditAction)) return badRequest("Unknown action");
  const since = params.get("since");
  const until = params.get("until");
  if ((since && !isTimestamp(since)) || (until && !isTimestamp(until))) {
    return badRequest("since and until must be ISO timestamps");
  }
  const beforeParam = params.get("before");
  const before = beforeParam === null ? undefined : Number(beforeParam);
  if (before !== undefined && !(Number.isInteger(before) && before > 0)) return badRequest("before must be an entry id");
  const limitParam = params.get("limit");
  const limit = limitParam === null ? DEFAULT_LIMIT : Number(limitParam);
  if (!(Number.isInteger(limit) && limit > 0 && limit <= MAX_LIMIT)) {
    return badRequest(`limit must be 1 to ${MAX_LIMIT}`);
  }

  const [page, actors] = await Promise.all([
    listActivity({
      actor: params.get("actor")?.toLowerCase() || undefined,
      actions: actions.length ? actions : undefined,
      requestId: params.get("requestId") || undefined,
      since: since || undefined,
      until: until || undefined,
      before,
      limit,
    }),
    listActors(),
  ]);
  return NextResponse.json({ ...page, actors }, { headers: { "Cache-Control": "no-store" } });
}
