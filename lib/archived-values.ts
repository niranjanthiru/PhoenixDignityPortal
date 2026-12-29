// Shared with the browser, so this can't import anything server-only.

export type RequestArchiveInfo = {
  /** When the request was archived; null while it's active. */
  archivedAt: string | null;
  archivedBy: string | null;
};

export const NOT_ARCHIVED: RequestArchiveInfo = { archivedAt: null, archivedBy: null };
