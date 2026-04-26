"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  datePresets,
  isAllDates,
  rangeLabel,
  sameRange,
  type DateRange,
} from "@/lib/date-range";

const CALENDAR = (
  <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 opacity-60">
    <path
      fillRule="evenodd"
      d="M5.75 2a.75.75 0 0 1 .75.75V4h7V2.75a.75.75 0 0 1 1.5 0V4h.25A2.75 2.75 0 0 1 18 6.75v8.5A2.75 2.75 0 0 1 15.25 18H4.75A2.75 2.75 0 0 1 2 15.25v-8.5A2.75 2.75 0 0 1 4.75 4H5V2.75A.75.75 0 0 1 5.75 2Zm-1 5.5c-.69 0-1.25.56-1.25 1.25v6.5c0 .69.56 1.25 1.25 1.25h10.5c.69 0 1.25-.56 1.25-1.25v-6.5c0-.69-.56-1.25-1.25-1.25H4.75Z"
      clipRule="evenodd"
    />
  </svg>
);

/**
 * Toolbar button for the submitted-date filter: quick picks (this month, last
 * 30 days, …) or a custom from/to range, both ends inclusive.
 */
export function DateRangeMenu({
  value,
  onChange,
}: {
  value: DateRange;
  onChange: (range: DateRange) => void;
}) {
  const [open, setOpen] = useState(false);
  const [alignRight, setAlignRight] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Open to the left instead when the panel would run off the right edge.
  useLayoutEffect(() => {
    if (!open || !panelRef.current || !rootRef.current) return;
    const panelWidth = panelRef.current.offsetWidth;
    const left = rootRef.current.getBoundingClientRect().left;
    setAlignRight(left + panelWidth > window.innerWidth - 8);
  }, [open]);

  const presets = datePresets();
  const active = !isAllDates(value);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={`Submitted: ${rangeLabel(value)}`}
        onClick={() => setOpen((o) => !o)}
        className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary ${active ? "border-primary/40 bg-primary/5 text-primary" : "border-foreground/15 hover:bg-foreground/5"}`}
      >
        {CALENDAR}
        {rangeLabel(value)}
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 opacity-60">
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.17l3.71-3.94a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06Z"
            clipRule="evenodd"
          />
        </svg>
      </button>

      {open && (
        <div
          ref={panelRef}
          role="group"
          aria-label="Filter by date submitted"
          className={`absolute top-full z-40 mt-1 w-72 max-w-[calc(100vw-2rem)] rounded-lg border border-foreground/10 bg-background shadow-lg ${alignRight ? "right-0" : "left-0"}`}
        >
          <ul className="py-1.5">
            {presets.map((preset) => {
              const selected = sameRange(preset.range, value);
              return (
                <li key={preset.key}>
                  <button
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      onChange(preset.range);
                      setOpen(false);
                      buttonRef.current?.focus();
                    }}
                    className={`flex w-full cursor-pointer items-center justify-between px-3 py-1.5 text-left text-sm hover:bg-foreground/5 ${selected ? "font-medium text-primary" : ""}`}
                  >
                    {preset.label}
                    {selected && (
                      <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
                        <path
                          fillRule="evenodd"
                          d="M16.7 4.15a.75.75 0 0 1 .15 1.05l-8 10.5a.75.75 0 0 1-1.13.08l-4.5-4.5a.75.75 0 0 1 1.06-1.06l3.9 3.9 7.47-9.82a.75.75 0 0 1 1.05-.15Z"
                          clipRule="evenodd"
                        />
                      </svg>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
          <fieldset className="border-t border-foreground/10 px-3 pt-2 pb-3">
            <legend className="sr-only">Custom range</legend>
            <p aria-hidden="true" className="pt-2 pb-1.5 text-xs font-medium text-muted">
              Custom range
            </p>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-muted">
                From
                <input
                  type="date"
                  value={value.from ?? ""}
                  max={value.to ?? undefined}
                  onChange={(e) => onChange({ ...value, from: e.target.value || null })}
                  className="mt-1 block w-full rounded-md border border-foreground/15 bg-transparent px-2 py-1.5 text-sm text-foreground outline-none focus:border-primary"
                />
              </label>
              <label className="text-xs text-muted">
                To
                <input
                  type="date"
                  value={value.to ?? ""}
                  min={value.from ?? undefined}
                  onChange={(e) => onChange({ ...value, to: e.target.value || null })}
                  className="mt-1 block w-full rounded-md border border-foreground/15 bg-transparent px-2 py-1.5 text-sm text-foreground outline-none focus:border-primary"
                />
              </label>
            </div>
          </fieldset>
        </div>
      )}
    </div>
  );
}
