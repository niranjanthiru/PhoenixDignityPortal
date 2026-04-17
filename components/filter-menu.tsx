"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Chip, type ChipOption } from "@/components/chip-select";

export type FilterOption = ChipOption & { count: number };

/** A toolbar button that opens a checklist; picking several options matches any of them. */
export function FilterMenu({
  label,
  options,
  selected,
  onChange,
}: {
  label: string;
  options: FilterOption[];
  selected: string[];
  onChange: (selected: string[]) => void;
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

  const toggle = (value: string) =>
    onChange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value]);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((o) => !o)}
        className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary ${selected.length ? "border-primary/40 bg-primary/5 text-primary" : "border-foreground/15 hover:bg-foreground/5"}`}
      >
        {label}
        {selected.length > 0 && (
          <span className="rounded-full bg-primary px-1.5 text-xs font-medium text-white">
            {selected.length}
          </span>
        )}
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
          aria-label={`Filter by ${label}`}
          className={`absolute top-full z-40 mt-1 flex max-h-96 w-72 max-w-[calc(100vw-2rem)] flex-col rounded-lg border border-foreground/10 bg-background shadow-lg ${alignRight ? "right-0" : "left-0"}`}
        >
          <ul className="overflow-y-auto py-1.5">
            {options.map((option) => (
              <li key={option.value}>
                <label className="flex cursor-pointer items-center gap-2.5 px-3 py-1.5 hover:bg-foreground/5">
                  <input
                    type="checkbox"
                    checked={selected.includes(option.value)}
                    onChange={() => toggle(option.value)}
                    className="h-4 w-4 shrink-0 accent-[var(--primary)]"
                  />
                  <Chip option={option} className="min-w-0 truncate" />
                  <span className="ml-auto pl-2 text-xs text-muted tabular-nums">{option.count}</span>
                </label>
              </li>
            ))}
          </ul>
          {selected.length > 0 && (
            <div className="border-t border-foreground/10 px-1.5 py-1.5">
              <button
                type="button"
                onClick={() => onChange([])}
                className="w-full cursor-pointer rounded-md px-2 py-1.5 text-left text-sm text-muted hover:bg-foreground/5 hover:text-foreground"
              >
                Clear {label.toLowerCase()} filter
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
