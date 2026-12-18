import "server-only";
import { getSql } from "@/lib/db";
import type { AuditAction, AuditDetails, AuditEntry } from "@/lib/audit-values";
import type { OptionDraft } from "@/lib/option-list";

// The audit trail. Entries are written after the change they describe has been
// saved. Writing one is best-effort: if it fails, the error is logged and the
// change still goes through, so a logging hiccup never blocks someone's work.

type NewEntry = {
  [A in AuditAction]: { actor: string; action: A; requestId?: string | null; details: AuditDetails[A] };
}[AuditAction];

export async function recordActivity(...entries: NewEntry[]): Promise<void> {
  if (entries.length === 0) return;
  try {
    await getSql()`
      INSERT INTO audit_log (actor, action, request_id, details)
      SELECT * FROM unnest(
        ${entries.map((e) => e.actor.toLowerCase())}::text[],
        ${entries.map((e) => e.action)}::text[],
        ${entries.map((e) => e.requestId ?? null)}::text[],
        ${entries.map((e) => JSON.stringify(e.details))}::jsonb[]
      )
    `;
  } catch (error) {
    console.error("Couldn't write to the audit log", error, entries);
  }
}

function toEntry(row: Record<string, unknown>): AuditEntry {
  return {
    id: Number(row.id),
    at: (row.at as Date).toISOString(),
    actor: row.actor as string,
    action: row.action,
    requestId: (row.request_id as string | null) ?? null,
    details: row.details,
  } as AuditEntry;
}

export type ActivityQuery = {
  actor?: string;
  actions?: AuditAction[];
  requestId?: string;
  /** ISO timestamps; `until` is exclusive. */
  since?: string;
  until?: string;
  /** Only entries older than this id (for "load more"). */
  before?: number;
  limit: number;
};

/** Newest first. Returns one page plus whether there are more. */
export async function listActivity(q: ActivityQuery): Promise<{ entries: AuditEntry[]; hasMore: boolean }> {
  const rows = await getSql()`
    SELECT id, at, actor, action, request_id, details FROM audit_log
    WHERE (${q.actor ?? null}::text IS NULL OR actor = ${q.actor ?? null})
      AND (${q.actions ?? null}::text[] IS NULL OR action = ANY(${q.actions ?? null}::text[]))
      AND (${q.requestId ?? null}::text IS NULL OR request_id = ${q.requestId ?? null})
      AND (${q.since ?? null}::timestamptz IS NULL OR at >= ${q.since ?? null}::timestamptz)
      AND (${q.until ?? null}::timestamptz IS NULL OR at < ${q.until ?? null}::timestamptz)
      AND (${q.before ?? null}::bigint IS NULL OR id < ${q.before ?? null}::bigint)
    ORDER BY id DESC
    LIMIT ${q.limit + 1}
  `;
  return { entries: rows.slice(0, q.limit).map(toEntry), hasMore: rows.length > q.limit };
}

/** Everyone who appears in the log, A–Z, for the user filter. */
export async function listActors(): Promise<string[]> {
  const rows = await getSql()`SELECT DISTINCT actor FROM audit_log ORDER BY actor`;
  return rows.map((row) => row.actor as string);
}

type ListItem = { id: number; name: string; color: string; isDefault?: boolean };

/**
 * What an edit to a dropdown list changed, comparing the list before with what
 * was saved (items keep their id when renamed; new items have none).
 */
export function diffList(before: ListItem[], saved: OptionDraft[], after: ListItem[]) {
  const beforeById = new Map(before.map((item) => [item.id, item]));
  const keptIds = new Set(saved.flatMap((s) => (s.id === undefined ? [] : [s.id])));
  const kept = saved.filter((s) => s.id !== undefined && beforeById.has(s.id));
  // Compared by id, so renaming the default isn't reported as a new default.
  const oldDefault = before.find((item) => item.isDefault);
  const savedDefault = saved.find((s) => s.isDefault);
  const newDefaultName = after.find((item) => item.isDefault)?.name;
  const keptOrderBefore = before.filter((item) => keptIds.has(item.id)).map((item) => item.id);
  const keptOrderAfter = kept.map((s) => s.id);
  return {
    added: saved.filter((s) => s.id === undefined || !beforeById.has(s.id)).map((s) => s.name),
    removed: before.filter((item) => !keptIds.has(item.id)).map((item) => item.name),
    renamed: kept.flatMap((s) => {
      const old = beforeById.get(s.id!)!;
      return old.name !== s.name ? [{ from: old.name, to: s.name }] : [];
    }),
    recolored: kept.filter((s) => beforeById.get(s.id!)!.color !== s.color).map((s) => s.name),
    reordered: keptOrderBefore.some((id, i) => id !== keptOrderAfter[i]),
    defaultChanged:
      savedDefault && newDefaultName && (savedDefault.id === undefined || savedDefault.id !== oldDefault?.id)
        ? { from: oldDefault?.name ?? null, to: newDefaultName }
        : null,
  };
}
