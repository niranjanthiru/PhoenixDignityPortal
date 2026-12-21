import "server-only";
import { getSql } from "@/lib/db";
import type { RequestNote } from "@/lib/note-values";

// Notes on requests. Reads aren't cached, so new notes show up for everyone
// straight away.

export type NoteCaller = { email: string; role: string };

const isAdmin = (caller: NoteCaller) => caller.role === "admin";

function toNote(row: Record<string, unknown>, caller: NoteCaller): RequestNote {
  const mine = row.created_by === caller.email;
  return {
    id: row.id as number,
    body: row.body as string,
    createdAt: (row.created_at as Date).toISOString(),
    createdBy: row.created_by as string,
    updatedAt: row.updated_at ? (row.updated_at as Date).toISOString() : null,
    mine,
    canDelete: mine || isAdmin(caller),
  };
}

/** A request's notes, oldest first. */
export async function listNotes(requestId: string, caller: NoteCaller): Promise<RequestNote[]> {
  const rows = await getSql()`
    SELECT id, body, created_at, created_by, updated_at FROM care_request_notes
    WHERE request_id = ${requestId}
    ORDER BY created_at, id
  `;
  return rows.map((row) => toNote(row, caller));
}

/** How many notes each request has; requests without notes are left out. */
export async function getNoteCounts(): Promise<Map<string, number>> {
  const rows = await getSql()`
    SELECT request_id, count(*)::int AS count FROM care_request_notes GROUP BY request_id
  `;
  return new Map(rows.map((row) => [row.request_id as string, row.count as number]));
}

export async function getNoteCount(requestId: string): Promise<number> {
  const [row] = await getSql()`
    SELECT count(*)::int AS count FROM care_request_notes WHERE request_id = ${requestId}
  `;
  return row.count as number;
}

export async function addNote(requestId: string, body: string, caller: NoteCaller): Promise<RequestNote> {
  const [row] = await getSql()`
    INSERT INTO care_request_notes (request_id, body, created_by)
    VALUES (${requestId}, ${body}, ${caller.email})
    RETURNING id, body, created_at, created_by, updated_at
  `;
  return toNote(row, caller);
}

/**
 * Edits a note the caller wrote. Returns null if the request has no such note,
 * or "forbidden" if someone else wrote it.
 */
export async function editNote(
  requestId: string,
  noteId: number,
  body: string,
  caller: NoteCaller,
): Promise<{ note: RequestNote; previousBody: string } | null | "forbidden"> {
  const [row] = await getSql()`
    WITH old AS (
      SELECT id, body FROM care_request_notes
      WHERE id = ${noteId} AND request_id = ${requestId} AND created_by = ${caller.email}
      FOR UPDATE
    )
    UPDATE care_request_notes n SET body = ${body}, updated_at = now()
    FROM old WHERE n.id = old.id
    RETURNING n.id, n.body, n.created_at, n.created_by, n.updated_at, old.body AS previous_body
  `;
  if (row) return { note: toNote(row, caller), previousBody: row.previous_body as string };
  return (await noteExists(requestId, noteId)) ? "forbidden" : null;
}

/** Deletes a note the caller wrote (or any note, for admins), returning what it said. Same null/"forbidden" as editNote. */
export async function deleteNote(
  requestId: string,
  noteId: number,
  caller: NoteCaller,
): Promise<{ body: string; author: string } | null | "forbidden"> {
  const [row] = await getSql()`
    DELETE FROM care_request_notes
    WHERE id = ${noteId} AND request_id = ${requestId}
      AND (created_by = ${caller.email} OR ${isAdmin(caller)})
    RETURNING body, created_by
  `;
  if (row) return { body: row.body as string, author: row.created_by as string };
  return (await noteExists(requestId, noteId)) ? "forbidden" : null;
}

async function noteExists(requestId: string, noteId: number) {
  const [row] = await getSql()`
    SELECT 1 FROM care_request_notes WHERE id = ${noteId} AND request_id = ${requestId}
  `;
  return Boolean(row);
}
