// Shared with the browser, so this can't import anything server-only.

export const MAX_NOTE_LENGTH = 5000;

export type RequestNote = {
  id: number;
  body: string;
  createdAt: string;
  createdBy: string;
  /** null if never edited. */
  updatedAt: string | null;
  /** Whether the caller wrote it (and so can edit it). */
  mine: boolean;
  /** Whether the caller can delete it: the author, or an admin. */
  canDelete: boolean;
};

/** The trimmed note, or an error message. */
export function checkNoteBody(body: unknown): { body: string } | { error: string } {
  if (typeof body !== "string") return { error: "body must be text" };
  const trimmed = body.trim();
  if (!trimmed) return { error: "Write something first" };
  if (trimmed.length > MAX_NOTE_LENGTH) {
    return { error: `Notes can be at most ${MAX_NOTE_LENGTH.toLocaleString("en-US")} characters` };
  }
  return { body: trimmed };
}
