"use client";

import { useEffect, useState } from "react";
import { DateRangeMenu } from "@/components/date-range-menu";
import { apiFetch } from "@/lib/api-client";
import { ACTION_GROUPS, describeEntry, entryQuote, type AuditEntry } from "@/lib/audit-values";
import { ALL_DATES, isAllDates, type DateRange } from "@/lib/date-range";

type Page = { entries: AuditEntry[]; hasMore: boolean; actors: string[] };

const PAGE_SIZE = 50;

const timeFormat = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });
const dayFormat = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "short", day: "numeric", year: "numeric" });
const fullFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "full", timeStyle: "long" });

/** "niru@example.com" -> "niru" (the full email is in the tooltip). */
const shortName = (email: string) => email.split("@")[0];

/** Start of the local day after `day` ("YYYY-MM-DD"), as an ISO timestamp. */
function nextDayStart(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d + 1).toISOString();
}
function dayStart(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d).toISOString();
}

function dayHeading(iso: string) {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return dayFormat.format(date);
}

const GROUP_OF = new Map(ACTION_GROUPS.flatMap((g) => g.actions.map((a) => [a, g.key])));
const GROUP_DOT: Record<string, string> = {
  "sign-ins": "bg-slate-400",
  status: "bg-amber-400",
  delivery: "bg-sky-500",
  printing: "bg-emerald-500",
  archive: "bg-stone-500",
  notes: "bg-violet-500",
  lists: "bg-pink-500",
};

type Filters = {
  actor: string;
  group: string;
  dates: DateRange;
  request: { id: string; name: string } | null;
};

const NO_FILTERS: Filters = { actor: "", group: "", dates: ALL_DATES, request: null };

function activityUrl(f: Filters, before?: number) {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
  if (f.actor) params.set("actor", f.actor);
  for (const action of ACTION_GROUPS.find((g) => g.key === f.group)?.actions ?? []) params.append("action", action);
  if (f.request) params.set("requestId", f.request.id);
  if (f.dates.from) params.set("since", dayStart(f.dates.from));
  if (f.dates.to) params.set("until", nextDayStart(f.dates.to));
  if (before !== undefined) params.set("before", String(before));
  return `/api/activity?${params}`;
}

// Shares an in-flight load, so React Strict Mode running the effect twice in
// development still sends one request.
const pending = new Map<string, Promise<Page>>();

function loadPage(url: string) {
  let promise = pending.get(url);
  if (!promise) {
    promise = apiFetch(url)
      .then(async (res) => {
        if (!res.ok) throw new Error(`Request failed (${res.status})`);
        return (await res.json()) as Page;
      })
      .finally(() => pending.delete(url));
    pending.set(url, promise);
  }
  return promise;
}

/** The audit trail: who did what and when, newest first, with filters. */
export function ActivityLog() {
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [page, setPage] = useState<Page | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [actors, setActors] = useState<string[]>([]);
  const [attempt, setAttempt] = useState(0);

  const url = activityUrl(filters);
  const loading = loadedFor !== url && !error;

  useEffect(() => {
    let ignore = false;
    loadPage(url)
      .then((loaded) => {
        if (ignore) return;
        setPage(loaded);
        setActors(loaded.actors);
        setLoadedFor(url);
      })
      .catch(() => !ignore && setError(true));
    return () => {
      ignore = true;
    };
    // attempt re-runs the load after "Try again".
  }, [url, attempt]);

  function update(change: Partial<Filters>) {
    setError(false);
    setFilters((f) => ({ ...f, ...change }));
  }

  async function loadMore() {
    if (!page || loadingMore) return;
    setLoadingMore(true);
    try {
      const more = await loadPage(activityUrl(filters, page.entries.at(-1)?.id));
      setPage({ ...more, entries: [...page.entries, ...more.entries] });
    } catch {
      setError(true);
    } finally {
      setLoadingMore(false);
    }
  }

  const filtered = filters.actor !== "" || filters.group !== "" || !isAllDates(filters.dates) || filters.request !== null;
  const entries = page?.entries ?? [];

  return (
    <section className="mx-auto w-full max-w-7xl px-4 pt-8 pb-12 sm:px-6">
      <h2 className="text-2xl font-semibold tracking-tight text-black">Activity</h2>
      <p className="mt-1 text-sm text-muted">
        Everything people have done in the portal, newest first. Entries can&apos;t be edited or deleted.
      </p>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <select
          value={filters.actor}
          onChange={(e) => update({ actor: e.target.value })}
          aria-label="Filter by person"
          className={`rounded-lg border px-3 py-2 text-sm ${filters.actor ? "border-primary/40 bg-primary/5 text-primary" : "border-foreground/15 bg-background"}`}
        >
          <option value="">Everyone</option>
          {/* Keeps a chosen person listed even before the list loads. */}
          {[...new Set([...(filters.actor ? [filters.actor] : []), ...actors])].map((actor) => (
            <option key={actor} value={actor}>
              {actor}
            </option>
          ))}
        </select>
        <select
          value={filters.group}
          onChange={(e) => update({ group: e.target.value })}
          aria-label="Filter by kind of activity"
          className={`rounded-lg border px-3 py-2 text-sm ${filters.group ? "border-primary/40 bg-primary/5 text-primary" : "border-foreground/15 bg-background"}`}
        >
          <option value="">All activity</option>
          {ACTION_GROUPS.map((g) => (
            <option key={g.key} value={g.key}>
              {g.label}
            </option>
          ))}
        </select>
        <DateRangeMenu value={filters.dates} onChange={(dates) => update({ dates })} />
        {filters.request && (
          <span className="inline-flex items-center gap-1 rounded-lg border border-primary/40 bg-primary/5 py-1.5 pr-1.5 pl-3 text-sm text-primary">
            Request: {filters.request.name || "no name"}
            <button
              type="button"
              onClick={() => update({ request: null })}
              aria-label="Stop filtering by this request"
              className="cursor-pointer rounded px-1 hover:bg-primary/10"
            >
              ×
            </button>
          </span>
        )}
        {filtered && (
          <button
            type="button"
            onClick={() => update(NO_FILTERS)}
            className="cursor-pointer rounded-lg px-2 py-2 text-sm font-medium text-primary hover:bg-primary/5"
          >
            Clear all
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-6 rounded-lg bg-red-500/10 px-4 py-3 text-sm text-red-700">
          Couldn&apos;t load the activity log.{" "}
          <button
            type="button"
            onClick={() => {
              setError(false);
              setAttempt((n) => n + 1);
            }}
            className="cursor-pointer font-medium underline underline-offset-2">
            Try again
          </button>
        </p>
      )}

      <div className={`mt-6 transition-opacity ${loading && page ? "opacity-50" : ""}`} aria-busy={loading}>
        {!page && !error && (
          <div className="space-y-3">
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="h-10 animate-pulse rounded bg-foreground/10" />
            ))}
          </div>
        )}
        {page && entries.length === 0 && !loading && (
          <p className="rounded-xl border border-foreground/10 px-4 py-10 text-center text-sm text-muted">
            {filtered ? "No activity matches these filters." : "No activity yet."}
          </p>
        )}

        {entries.length > 0 && (
          <ol className="space-y-6">
            {groupByDay(entries).map(([day, dayEntries]) => (
              <li key={day}>
                <h3 className="sticky top-0 z-10 bg-background/95 py-1.5 text-xs font-medium tracking-wide text-muted uppercase backdrop-blur">
                  {dayHeading(dayEntries[0].at)}
                </h3>
                <ol className="mt-1 divide-y divide-foreground/10 rounded-xl border border-foreground/10">
                  {dayEntries.map((entry) => (
                    <EntryRow
                      key={entry.id}
                      entry={entry}
                      onActor={(actor) => update({ actor })}
                      onRequest={(request) => update({ request })}
                    />
                  ))}
                </ol>
              </li>
            ))}
          </ol>
        )}

        {page?.hasMore && !loading && (
          <div className="mt-6 text-center">
            <button
              type="button"
              onClick={loadMore}
              disabled={loadingMore}
              className="cursor-pointer rounded-lg border border-foreground/15 px-4 py-2 text-sm font-medium hover:bg-foreground/5 disabled:cursor-wait disabled:opacity-60"
            >
              {loadingMore ? "Loading…" : "Load older activity"}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

function groupByDay(entries: AuditEntry[]): [string, AuditEntry[]][] {
  const days = new Map<string, AuditEntry[]>();
  for (const entry of entries) {
    const key = new Date(entry.at).toDateString();
    days.set(key, [...(days.get(key) ?? []), entry]);
  }
  return [...days];
}

function requestNameOf(entry: AuditEntry): string | null {
  return entry.requestId !== null && "requestName" in entry.details ? entry.details.requestName : null;
}

function EntryRow({
  entry,
  onActor,
  onRequest,
}: {
  entry: AuditEntry;
  onActor: (actor: string) => void;
  onRequest: (request: { id: string; name: string }) => void;
}) {
  const requestName = requestNameOf(entry);
  const quotes = entryQuote(entry);
  const denied = entry.action === "sign_in_denied";

  return (
    <li className="flex gap-3 px-4 py-3 text-sm">
      <time
        dateTime={entry.at}
        title={fullFormat.format(new Date(entry.at))}
        className="w-16 shrink-0 pt-px text-xs text-muted tabular-nums sm:w-20 sm:text-sm"
      >
        {timeFormat.format(new Date(entry.at))}
      </time>
      <span
        aria-hidden="true"
        className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${GROUP_DOT[GROUP_OF.get(entry.action) ?? ""] ?? "bg-foreground/30"}`}
      />
      <div className="min-w-0 flex-1">
        <p className={denied ? "text-red-700" : ""}>
          <button
            type="button"
            onClick={() => onActor(entry.actor)}
            title={`${entry.actor} — show only their activity`}
            className="cursor-pointer font-medium hover:text-primary hover:underline"
          >
            {shortName(entry.actor)}
          </button>{" "}
          {describeEntry(entry, { withRequest: false })}
          {requestName !== null && entry.requestId && (
            <>
              {" · "}
              <button
                type="button"
                onClick={() => onRequest({ id: entry.requestId!, name: requestName })}
                title="Show only this request's activity"
                className="cursor-pointer font-medium text-primary hover:underline"
              >
                {requestName || "Request with no name"}
              </button>
            </>
          )}
        </p>
        {quotes.length > 0 && (
          <div className="mt-1.5 space-y-1">
            {quotes.map((q, i) => (
              <blockquote
                key={i}
                className="border-l-2 border-foreground/15 pl-3 text-muted whitespace-pre-wrap break-words"
              >
                {q.label && <span className="mr-1.5 text-xs font-medium uppercase">{q.label}</span>}
                {q.text}
              </blockquote>
            ))}
          </div>
        )}
      </div>
    </li>
  );
}
