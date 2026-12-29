import "server-only";
import { getSql } from "@/lib/db";
import { NOT_ARCHIVED, type RequestArchiveInfo } from "@/lib/archived-values";

// Which requests are archived. Reads aren't cached, so changes are visible to
// everyone straight away.

function toInfo(row: Record<string, unknown>): RequestArchiveInfo {
  return {
    archivedAt: (row.archived_at as Date).toISOString(),
    archivedBy: row.archived_by as string,
  };
}

/** Every archived request, by request id. */
export async function getArchivedRequests(): Promise<Map<string, RequestArchiveInfo>> {
  const rows = await getSql()`SELECT request_id, archived_at, archived_by FROM care_request_archived`;
  return new Map(rows.map((row) => [row.request_id as string, toInfo(row)]));
}

export async function getArchived(requestId: string): Promise<RequestArchiveInfo> {
  const [row] = await getSql()`
    SELECT archived_at, archived_by FROM care_request_archived WHERE request_id = ${requestId}
  `;
  return row ? toInfo(row) : NOT_ARCHIVED;
}

/**
 * Archives requests (now, by `by`) or puts them back on the main list. Returns
 * each request's new state, and which ones actually changed (archiving one
 * that's already archived keeps its original time and person).
 */
export async function setArchived(
  requestIds: string[],
  archived: boolean,
  by: string,
): Promise<{ id: string; info: RequestArchiveInfo; changed: boolean }[]> {
  if (!archived) {
    const removed = await getSql()`
      DELETE FROM care_request_archived WHERE request_id = ANY(${requestIds}::text[])
      RETURNING request_id
    `;
    const changed = new Set(removed.map((row) => row.request_id as string));
    return requestIds.map((id) => ({ id, info: NOT_ARCHIVED, changed: changed.has(id) }));
  }
  const added = await getSql()`
    INSERT INTO care_request_archived (request_id, archived_by)
    SELECT id, ${by} FROM unnest(${requestIds}::text[]) AS id
    ON CONFLICT (request_id) DO NOTHING
    RETURNING request_id
  `;
  const changed = new Set(added.map((row) => row.request_id as string));
  const rows = await getSql()`
    SELECT request_id, archived_at, archived_by FROM care_request_archived
    WHERE request_id = ANY(${requestIds}::text[])
  `;
  return rows.map((row) => ({
    id: row.request_id as string,
    info: toInfo(row),
    changed: changed.has(row.request_id as string),
  }));
}
