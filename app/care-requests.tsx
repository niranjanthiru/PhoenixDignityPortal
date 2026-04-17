"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import type { CareRequestDetail, CareRequestSummary } from "@/lib/care-requests";

const dateFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});
const dateTimeFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
});

// Timestamps are the sheet's local wall-clock time with no offset, so parsing
// and formatting them in the browser's zone shows them unchanged.
function formatDate(value: string | null, withTime = false) {
  if (!value) return "—";
  return (withTime ? dateTimeFormat : dateFormat).format(new Date(value));
}

/** "Delivery / Entrega, Pickup / Recolección" -> "Delivery, Pickup" */
function english(value: string) {
  return value
    .split(", ")
    .map((part) => part.split(" / ")[0])
    .join(", ");
}

async function getJson<T>(url: string): Promise<T> {
  const res = await apiFetch(url);
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return res.json();
}

// Shares an in-flight list request, so React Strict Mode running the mount
// effect twice in development still sends one request.
let pendingList: Promise<{ requests: CareRequestSummary[] }> | null = null;

function loadRequests() {
  pendingList ??= getJson<{ requests: CareRequestSummary[] }>("/api/requests").finally(() => {
    pendingList = null;
  });
  return pendingList;
}

type Selected = { row: number; detail: CareRequestDetail | null; error: boolean };

export function CareRequests() {
  const [requests, setRequests] = useState<CareRequestSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Selected | null>(null);
  // The row whose details should be shown; responses for any other row
  // (from clicking quickly between rows) are ignored.
  const openRow = useRef<number | null>(null);

  useEffect(() => {
    loadRequests()
      .then((data) => setRequests(data.requests))
      .catch(() => setError("Couldn't load care package requests. Please refresh to try again."));
  }, []);

  // Fetched from the click itself rather than an effect, so each click sends
  // exactly one request.
  function openRequest(row: number) {
    openRow.current = row;
    setSelected({ row, detail: null, error: false });
    getJson<CareRequestDetail>(`/api/requests/${row}`)
      .then((detail) => {
        if (openRow.current === row) setSelected({ row, detail, error: false });
      })
      .catch(() => {
        if (openRow.current === row) setSelected({ row, detail: null, error: true });
      });
  }

  const closeRequest = useCallback(() => {
    openRow.current = null;
    setSelected(null);
  }, []);

  const filtered = useMemo(() => {
    if (!requests) return [];
    const q = query.trim().toLowerCase();
    if (!q) return requests;
    return requests.filter((r) =>
      [r.name, r.phone, r.language, r.delivery, r.housing]
        .some((field) => field.toLowerCase().includes(q)),
    );
  }, [requests, query]);

  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Care package requests</h2>
          <p className="mt-1 text-sm text-foreground/60">
            {requests
              ? `${filtered.length === requests.length ? requests.length : `${filtered.length} of ${requests.length}`} requests · newest first`
              : "Loading…"}
          </p>
        </div>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search name, phone, language…"
          aria-label="Search requests"
          className="w-full rounded-lg border border-foreground/15 bg-transparent px-3 py-2 text-sm outline-none focus:border-foreground/40 sm:w-72"
        />
      </div>

      {error && (
        <p role="alert" className="mt-6 rounded-lg bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}

      {!error && (
        <div className="mt-6 overflow-hidden rounded-xl border border-foreground/10">
          <table className="w-full text-left text-sm">
            <thead className="bg-foreground/[0.03] text-xs uppercase tracking-wide text-foreground/60">
              <tr>
                <th className="px-4 py-3 font-medium">Submitted</th>
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="hidden px-4 py-3 font-medium md:table-cell">Phone</th>
                <th className="hidden px-4 py-3 font-medium sm:table-cell">Household</th>
                <th className="px-4 py-3 font-medium">Receive by</th>
                <th className="hidden px-4 py-3 font-medium lg:table-cell">Housing</th>
                <th className="hidden px-4 py-3 font-medium lg:table-cell">First?</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-foreground/10">
              {!requests &&
                Array.from({ length: 6 }, (_, i) => (
                  <tr key={i}>
                    <td colSpan={7} className="px-4 py-3">
                      <div className="h-4 animate-pulse rounded bg-foreground/10" />
                    </td>
                  </tr>
                ))}
              {requests && filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-foreground/60">
                    No requests match “{query}”.
                  </td>
                </tr>
              )}
              {filtered.map((r) => (
                <tr
                  key={r.row}
                  tabIndex={0}
                  onClick={() => openRequest(r.row)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      openRequest(r.row);
                    }
                  }}
                  className="cursor-pointer outline-none hover:bg-foreground/[0.03] focus-visible:bg-foreground/[0.06]"
                >
                  <td className="whitespace-nowrap px-4 py-3 text-foreground/70">{formatDate(r.submittedAt)}</td>
                  <td className="px-4 py-3 font-medium">{r.name || "—"}</td>
                  <td className="hidden whitespace-nowrap px-4 py-3 md:table-cell">{r.phone || "—"}</td>
                  <td className="hidden px-4 py-3 sm:table-cell">{r.householdSize || "—"}</td>
                  <td className="px-4 py-3">{english(r.delivery) || "—"}</td>
                  <td className="hidden px-4 py-3 lg:table-cell">{english(r.housing) || "—"}</td>
                  <td className="hidden px-4 py-3 lg:table-cell">{english(r.firstPackage) || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selected && (
        <RequestPanel detail={selected.detail} error={selected.error} onClose={closeRequest} />
      )}
    </section>
  );
}

function RequestPanel({
  detail,
  error,
  onClose,
}: {
  detail: CareRequestDetail | null;
  error: boolean;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden="true" />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="request-title"
        className="relative flex h-full w-full max-w-xl flex-col bg-background shadow-xl"
      >
        <header className="flex items-start justify-between gap-4 border-b border-foreground/10 px-6 py-4">
          <div>
            <h3 id="request-title" className="text-lg font-semibold">
              {detail?.name || (error ? "Request" : "Loading…")}
            </h3>
            {detail && (
              <p className="text-sm text-foreground/60">
                Submitted {formatDate(detail.submittedAt, true)} · Sheet row {detail.row}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            autoFocus
            className="rounded-lg px-2 py-1 text-sm text-foreground/60 hover:bg-foreground/5 hover:text-foreground"
          >
            Close
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          {error && (
            <p role="alert" className="text-sm text-red-700 dark:text-red-400">
              Couldn&apos;t load this request.
            </p>
          )}
          {!detail && !error && (
            <div className="space-y-4">
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} className="h-10 animate-pulse rounded bg-foreground/10" />
              ))}
            </div>
          )}
          {detail && (
            <dl className="divide-y divide-foreground/10">
              {detail.answers.map((a, i) => (
                <div key={i} className="py-3">
                  <dt className="text-xs font-medium text-foreground/60" title={a.fullQuestion}>
                    {a.question}
                  </dt>
                  <dd className="mt-1 whitespace-pre-wrap break-words text-sm">{a.answer}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </aside>
    </div>
  );
}
