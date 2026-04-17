import "server-only";
import { getSql } from "@/lib/db";
import { UNASSIGNED, type Assignee, type RequestAssignmentInfo } from "@/lib/assignee-values";
import type { ChipColor } from "@/lib/chip-colors";
import type { OptionDraft } from "@/lib/option-list";

// The delivery list and each request's assignment live in the database, like
// statuses. Reads aren't cached, so changes are visible to everyone straight away.

export async function listAssignees(): Promise<Assignee[]> {
  const rows = await getSql()`
    SELECT id, name, color FROM delivery_assignees ORDER BY position, id
  `;
  return rows.map((row) => ({
    id: row.id as number,
    name: row.name as string,
    color: row.color as ChipColor,
  }));
}

/**
 * Replaces the whole list, in order, in one transaction. Items with an id are
 * updated (so their assignments are kept), items without one are added, and
 * anyone left out is removed, which unassigns their requests.
 */
export async function replaceAssignees(list: OptionDraft[]): Promise<Assignee[]> {
  const sql = getSql();
  const keep = list.flatMap((a) => (a.id === undefined ? [] : [a.id]));
  await sql.transaction([
    sql`DELETE FROM delivery_assignees WHERE NOT (id = ANY(${keep}::integer[]))`,
    ...list.map((a, position) =>
      a.id === undefined
        ? sql`INSERT INTO delivery_assignees (name, color, position) VALUES (${a.name}, ${a.color}, ${position})`
        : sql`UPDATE delivery_assignees SET name = ${a.name}, color = ${a.color}, position = ${position} WHERE id = ${a.id}`,
    ),
  ]);
  return listAssignees();
}

export async function assigneeExists(id: number): Promise<boolean> {
  const rows = await getSql()`SELECT 1 FROM delivery_assignees WHERE id = ${id}`;
  return rows.length > 0;
}

function toInfo(row: Record<string, unknown>): RequestAssignmentInfo {
  return {
    assigneeId: row.assignee_id as number,
    assignmentUpdatedAt: (row.updated_at as Date).toISOString(),
    assignmentUpdatedBy: row.updated_by as string,
  };
}

/** Every saved assignment, by request id. */
export async function getAssignments(): Promise<Map<string, RequestAssignmentInfo>> {
  const rows = await getSql()`
    SELECT request_id, assignee_id, updated_at, updated_by FROM care_request_assignment
  `;
  return new Map(rows.map((row) => [row.request_id as string, toInfo(row)]));
}

export async function getAssignment(requestId: string): Promise<RequestAssignmentInfo> {
  const [row] = await getSql()`
    SELECT assignee_id, updated_at, updated_by FROM care_request_assignment
    WHERE request_id = ${requestId}
  `;
  return row ? toInfo(row) : UNASSIGNED;
}

/** Assigns a request's delivery, or unassigns it when assigneeId is null. */
export async function setAssignment(
  requestId: string,
  assigneeId: number | null,
  updatedBy: string,
): Promise<RequestAssignmentInfo> {
  if (assigneeId === null) {
    await getSql()`DELETE FROM care_request_assignment WHERE request_id = ${requestId}`;
    return UNASSIGNED;
  }
  const [row] = await getSql()`
    INSERT INTO care_request_assignment (request_id, assignee_id, updated_by)
    VALUES (${requestId}, ${assigneeId}, ${updatedBy})
    ON CONFLICT (request_id) DO UPDATE
      SET assignee_id = EXCLUDED.assignee_id, updated_by = EXCLUDED.updated_by, updated_at = now()
    RETURNING assignee_id, updated_at, updated_by
  `;
  return toInfo(row);
}
