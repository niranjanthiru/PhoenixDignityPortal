"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { describeEntry, entryQuote, type AuditEntry } from "@/lib/audit-values";

const dateTimeFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

const shortName = (email: string) => email.split("@")[0];

/**
 * A request's history from the audit trail, collapsed until opened. Reloads
 * when `refreshKey` changes while open (e.g. after a status change). Mount
 * with `key={requestId}`.
 */
export function RequestHistory({ requestId, refreshKey }: { requestId: string; refreshKey: string }) {
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!open) return;
    let ignore = false;
    apiFetch(`/api/requests/${encodeURIComponent(requestId)}/activity`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`Request failed (${res.status})`);
        const page = (await res.json()) as { entries: AuditEntry[]; hasMore: boolean };
        if (ignore) return;
        setEntries(page.entries);
        setHasMore(page.hasMore);
        setError(false);
      })
      .catch(() => !ignore && setError(true));
    return () => {
      ignore = true;
    };
  }, [open, requestId, refreshKey]);

  return (
    <section aria-labelledby="history-heading" className="mt-2 border-t border-foreground/10 pt-4">
      <h4 id="history-heading">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="flex w-full cursor-pointer items-center gap-1.5 text-xs font-medium text-muted hover:text-foreground"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            fill="currentColor"
            className={`h-4 w-4 transition-transform ${open ? "rotate-90" : ""}`}
          >
            <path fillRule="evenodd" d="M8.22 5.22a.75.75 0 0 1 1.06 0l4.25 4.25a.75.75 0 0 1 0 1.06l-4.25 4.25a.75.75 0 0 1-1.06-1.06L11.94 10 8.22 6.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
          </svg>
          History
        </button>
      </h4>

      {open && (
        <div className="mt-2">
          {error && (
            <p role="alert" className="text-sm text-red-700">
              Couldn&apos;t load the history.
            </p>
          )}
          {!entries && !error && <div className="h-10 animate-pulse rounded-lg bg-foreground/10" />}
          {entries && entries.length === 0 && (
            <p className="text-sm text-muted">Nobody has changed this request yet.</p>
          )}
          {entries && entries.length > 0 && (
            <ol className="relative ml-1 space-y-3 border-l border-foreground/15 pl-4">
              {entries.map((entry) => (
                <li key={entry.id} className="text-sm">
                  <span aria-hidden="true" className="absolute -left-[3.5px] mt-1.5 h-1.5 w-1.5 rounded-full bg-foreground/40" />
                  <p>
                    <span className="font-medium" title={entry.actor}>
                      {shortName(entry.actor)}
                    </span>{" "}
                    {describeEntry(entry, { withRequest: false })}
                  </p>
                  {entryQuote(entry).map((q, i) => (
                    <p key={i} className="mt-0.5 line-clamp-3 whitespace-pre-wrap break-words text-xs text-muted">
                      {q.label && <span className="mr-1 font-medium uppercase">{q.label}</span>}
                      {q.text}
                    </p>
                  ))}
                  <time dateTime={entry.at} className="text-xs text-muted">
                    {dateTimeFormat.format(new Date(entry.at))}
                  </time>
                </li>
              ))}
            </ol>
          )}
          {hasMore && <p className="mt-3 text-xs text-muted">Showing the latest 100 changes.</p>}
        </div>
      )}
    </section>
  );
}
