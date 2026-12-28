"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { RouteMapDialog } from "@/components/route-map-dialog";
import { apiFetch } from "@/lib/api-client";
import type { CareRequestDetail, CareRequestSummary } from "@/lib/care-requests";
import { MAX_STOPS_PER_ROUTE, isMappableAddress, mapsRoutes } from "@/lib/maps";

const EXTERNAL = (
  <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5">
    <path fillRule="evenodd" d="M4.25 5.5a.75.75 0 0 0-.75.75v8.5c0 .41.34.75.75.75h8.5a.75.75 0 0 0 .75-.75v-4a.75.75 0 0 1 1.5 0v4A2.25 2.25 0 0 1 12.75 17h-8.5A2.25 2.25 0 0 1 2 14.75v-8.5A2.25 2.25 0 0 1 4.25 4h5a.75.75 0 0 1 0 1.5h-5Zm7.25-.75c0-.41.34-.75.75-.75h3.5c.41 0 .75.34.75.75v3.5a.75.75 0 0 1-1.5 0V6.56l-5.22 5.22a.75.75 0 1 1-1.06-1.06l5.22-5.22h-1.69a.75.75 0 0 1-.75-.75Z" clipRule="evenodd" />
  </svg>
);

export const ARCHIVE_ICON = (
  <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
    <path d="M2 3a1 1 0 0 0-1 1v1a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1V4a1 1 0 0 0-1-1H2Z" />
    <path fillRule="evenodd" d="M2 7.5h16l-.81 7.71A2 2 0 0 1 15.2 17H4.8a2 2 0 0 1-1.99-1.79L2 7.5ZM7 11a1 1 0 0 1 1-1h4a1 1 0 1 1 0 2H8a1 1 0 0 1-1-1Z" clipRule="evenodd" />
  </svg>
);

/**
 * Floating bar for the selected requests: opens their addresses as a Google
 * Maps route, in the order they appear in the table. Each route link holds at
 * most MAX_STOPS_PER_ROUTE stops, so bigger selections get several links (one
 * click can't open several tabs without being blocked as pop-ups).
 */
export function SelectionBar({
  selected,
  onPrint,
  archived,
  onArchive,
  onClear,
}: {
  /** The selected requests, in table order. */
  selected: CareRequestSummary[];
  /** Prints these requests (and marks them as printed). */
  onPrint: (requests: CareRequestDetail[]) => void;
  /** Whether these are archived requests (so the button unarchives them). */
  archived: boolean;
  /** Archives these requests, or unarchives them when `archived`. */
  onArchive: (ids: string[]) => void;
  onClear: () => void;
}) {
  const mappable = selected.filter((r) => isMappableAddress(r.address));
  const skipped = selected.length - mappable.length;
  const routes = mapsRoutes(mappable.map((r) => r.address));
  const [showingMap, setShowingMap] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [printError, setPrintError] = useState<string | null>(null);

  // Fetches every selected request's answers, then prints them.
  async function print() {
    setPrintError(null);
    setPreparing(true);
    try {
      const res = await apiFetch("/api/requests/details", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: selected.map((r) => r.id) }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error ?? "Couldn't load the requests to print.");
      onPrint(body.requests as CareRequestDetail[]);
    } catch (e) {
      setPrintError(e instanceof Error ? e.message : "Couldn't load the requests to print.");
    } finally {
      setPreparing(false);
    }
  }

  return (
    <div
      role="region"
      aria-label="Selected requests"
      className="fixed inset-x-0 bottom-4 z-30 mx-auto flex w-fit max-w-[calc(100vw-2rem)] flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-foreground px-4 py-3 text-sm text-background shadow-xl"
    >
      <span className="font-medium" aria-live="polite">
        {selected.length} selected
        {skipped > 0 && (
          <span className="font-normal opacity-70">
            {" "}
            · {skipped} without an address {skipped === 1 ? "is" : "are"} left out
          </span>
        )}
      </span>

      {routes.length === 1 && (
        <a
          href={routes[0].url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg bg-background px-3 py-1.5 font-medium text-foreground hover:opacity-90"
        >
          Open {mappable.length === 1 ? "in" : "route in"} Google Maps
          {EXTERNAL}
          <span className="sr-only">(opens in a new tab)</span>
        </a>
      )}
      {routes.length > 1 && (
        <span className="flex flex-wrap items-center gap-2">
          <span className="opacity-70">Routes of {MAX_STOPS_PER_ROUTE} stops:</span>
          {routes.map((route, i) => (
            <a
              key={route.firstStop}
              href={route.url}
              target="_blank"
              rel="noopener noreferrer"
              title={`Stops ${route.firstStop}–${route.lastStop}`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-background px-3 py-1.5 font-medium text-foreground hover:opacity-90"
            >
              Route {i + 1}
              {EXTERNAL}
              <span className="sr-only">
                , stops {route.firstStop} to {route.lastStop} (opens in a new tab)
              </span>
            </a>
          ))}
        </span>
      )}

      {mappable.length > 0 && (
        <button
          type="button"
          onClick={() => setShowingMap(true)}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-background px-3 py-1.5 font-medium text-foreground hover:opacity-90"
        >
          <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
            <path fillRule="evenodd" d="M1 5.25A2.25 2.25 0 0 1 3.25 3h13.5A2.25 2.25 0 0 1 19 5.25v9.5A2.25 2.25 0 0 1 16.75 17H3.25A2.25 2.25 0 0 1 1 14.75v-9.5Zm1.5 5.81v3.69c0 .41.34.75.75.75h13.5c.41 0 .75-.34.75-.75v-2.69l-2.22-2.22a.75.75 0 0 0-1.06 0l-1.91 1.9.47.47a.75.75 0 1 1-1.06 1.06L6.53 8.62a.75.75 0 0 0-1.06 0L2.5 11.06Zm10-3.56a1 1 0 1 1 2 0 1 1 0 0 1-2 0Z" clipRule="evenodd" />
          </svg>
          Map image
        </button>
      )}

      <button
        type="button"
        onClick={print}
        disabled={preparing}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-background px-3 py-1.5 font-medium text-foreground hover:opacity-90 disabled:cursor-wait disabled:opacity-70"
      >
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
          <path fillRule="evenodd" d="M5 2.75C5 1.78 5.78 1 6.75 1h6.5c.97 0 1.75.78 1.75 1.75v3.55l.3.04c1.54.2 2.7 1.51 2.7 3.06v4.85c0 .97-.78 1.75-1.75 1.75H15v1.25c0 .97-.78 1.75-1.75 1.75h-6.5C5.78 19 5 18.22 5 17.25V16H3.75C2.78 16 2 15.22 2 14.25V9.4c0-1.55 1.16-2.86 2.7-3.06l.3-.04V2.75ZM13.5 6.13V2.75a.25.25 0 0 0-.25-.25h-6.5a.25.25 0 0 0-.25.25v3.38a41.3 41.3 0 0 1 7 0Zm-7 6.12v5c0 .14.11.25.25.25h6.5c.14 0 .25-.11.25-.25v-5a.25.25 0 0 0-.25-.25h-6.5a.25.25 0 0 0-.25.25Z" clipRule="evenodd" />
        </svg>
        {preparing ? "Preparing…" : "Print"}
      </button>

      <button
        type="button"
        onClick={() => onArchive(selected.map((r) => r.id))}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-background px-3 py-1.5 font-medium text-foreground hover:opacity-90"
      >
        {ARCHIVE_ICON}
        {archived ? "Unarchive" : "Archive"}
      </button>

      {printError && (
        <span role="alert" className="text-red-300">
          {printError}
        </span>
      )}

      <button
        type="button"
        onClick={onClear}
        className="cursor-pointer rounded-lg px-2 py-1.5 font-medium opacity-80 hover:opacity-100"
      >
        Clear selection
      </button>

      {/* Portalled so it doesn't inherit this bar's inverted text colours. */}
      {showingMap &&
        createPortal(
          <RouteMapDialog ids={mappable.map((r) => r.id)} onClose={() => setShowingMap(false)} />,
          document.body,
        )}
    </div>
  );
}
