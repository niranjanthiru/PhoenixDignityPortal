"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { RouteMapDialog } from "@/components/route-map-dialog";
import type { CareRequestSummary } from "@/lib/care-requests";
import { MAX_STOPS_PER_ROUTE, isMappableAddress, mapsRoutes } from "@/lib/maps";

const EXTERNAL = (
  <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5">
    <path fillRule="evenodd" d="M4.25 5.5a.75.75 0 0 0-.75.75v8.5c0 .41.34.75.75.75h8.5a.75.75 0 0 0 .75-.75v-4a.75.75 0 0 1 1.5 0v4A2.25 2.25 0 0 1 12.75 17h-8.5A2.25 2.25 0 0 1 2 14.75v-8.5A2.25 2.25 0 0 1 4.25 4h5a.75.75 0 0 1 0 1.5h-5Zm7.25-.75c0-.41.34-.75.75-.75h3.5c.41 0 .75.34.75.75v3.5a.75.75 0 0 1-1.5 0V6.56l-5.22 5.22a.75.75 0 1 1-1.06-1.06l5.22-5.22h-1.69a.75.75 0 0 1-.75-.75Z" clipRule="evenodd" />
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
  onClear,
}: {
  /** The selected requests, in table order. */
  selected: CareRequestSummary[];
  onClear: () => void;
}) {
  const mappable = selected.filter((r) => isMappableAddress(r.address));
  const skipped = selected.length - mappable.length;
  const routes = mapsRoutes(mappable.map((r) => r.address));
  const [showingMap, setShowingMap] = useState(false);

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
