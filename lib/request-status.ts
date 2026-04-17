import "server-only";
import type { ChipColor } from "@/lib/chip-colors";
import { getSql } from "@/lib/db";
import type { OptionDraft } from "@/lib/option-list";
import type { RequestStatusInfo, RequestStatusOption } from "@/lib/request-status-values";

// The status list and each request's status live in the database. Reads aren't
// cached, so changes are visible to everyone straight away.

export async function listStatuses(): Promise<RequestStatusOption[]> {
  const rows = await getSql()`
    SELECT id, name, color, is_default FROM request_statuses ORDER BY position, id
  `;
  return rows.map((row) => ({
    id: row.id as number,
    name: row.name as string,
    color: row.color as ChipColor,
    isDefault: row.is_default as boolean,
  }));
}

/**
 * Replaces the whole list, in order, in one transaction. Items with an id are
 * updated (so requests keep them), items without one are added, and statuses
 * left out are removed, which puts their requests back on the default.
 */
export async function replaceStatuses(list: OptionDraft[]): Promise<RequestStatusOption[]> {
  const sql = getSql();
  const keep = list.flatMap((s) => (s.id === undefined ? [] : [s.id]));
  await sql.transaction([
    sql`DELETE FROM request_statuses WHERE NOT (id = ANY(${keep}::integer[]))`,
    // Cleared first, so the one-default index allows moving the default.
    sql`UPDATE request_statuses SET is_default = false WHERE is_default`,
    ...list.map((s, position) =>
      s.id === undefined
        ? sql`INSERT INTO request_statuses (name, color, position, is_default)
              VALUES (${s.name}, ${s.color}, ${position}, ${s.isDefault === true})`
        : sql`UPDATE request_statuses
              SET name = ${s.name}, color = ${s.color}, position = ${position}, is_default = ${s.isDefault === true}
              WHERE id = ${s.id}`,
    ),
  ]);
  return listStatuses();
}

export async function statusExists(id: number): Promise<boolean> {
  const rows = await getSql()`SELECT 1 FROM request_statuses WHERE id = ${id}`;
  return rows.length > 0;
}

function toInfo(row: Record<string, unknown>): RequestStatusInfo {
  return {
    statusId: row.status_id as number,
    statusUpdatedAt: (row.updated_at as Date).toISOString(),
    statusUpdatedBy: row.updated_by as string,
  };
}

/** Every saved status, by request id. Requests without one are on the default. */
export async function getRequestStatuses(): Promise<Map<string, RequestStatusInfo>> {
  const rows = await getSql()`
    SELECT request_id, status_id, updated_at, updated_by FROM care_request_status
  `;
  return new Map(rows.map((row) => [row.request_id as string, toInfo(row)]));
}

/** The request's saved status, or null if it's on the default. */
export async function getRequestStatus(requestId: string): Promise<RequestStatusInfo | null> {
  const [row] = await getSql()`
    SELECT status_id, updated_at, updated_by FROM care_request_status WHERE request_id = ${requestId}
  `;
  return row ? toInfo(row) : null;
}

export async function setRequestStatus(
  requestId: string,
  statusId: number,
  updatedBy: string,
): Promise<RequestStatusInfo> {
  const [row] = await getSql()`
    INSERT INTO care_request_status (request_id, status_id, updated_by)
    VALUES (${requestId}, ${statusId}, ${updatedBy})
    ON CONFLICT (request_id) DO UPDATE
      SET status_id = EXCLUDED.status_id, updated_by = EXCLUDED.updated_by, updated_at = now()
    RETURNING status_id, updated_at, updated_by
  `;
  return toInfo(row);
}
