"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

// A dropdown of coloured chips, like a Google Sheets dropdown. It's a custom
// listbox rather than a native <select>, because browsers (Chrome on macOS in
// particular) ignore option colours. It follows the ARIA "select-only combobox"
// pattern: arrow keys, Home/End, Enter/Space and Escape all work.
//
// The list is rendered into document.body so the table's scroll container
// can't clip it, and positioned against the button.

export type ChipOption = {
  value: string;
  label: string;
  /** Tailwind classes for the chip's colours. */
  className?: string;
  /** Inline colours, for colours chosen at runtime. */
  style?: React.CSSProperties;
};

const GAP = 4;
const EDGE = 8;
// Rendered invisibly first so it can be measured and placed. Not
// visibility:hidden, which would stop it taking focus.
const MEASURING: React.CSSProperties = { top: 0, left: 0, opacity: 0 };

export function Chip({ option, className }: { option: ChipOption; className?: string }) {
  return (
    <span
      style={option.style}
      className={`inline-block rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap ${option.className ?? ""} ${className ?? ""}`}
    >
      {option.label}
    </span>
  );
}

export function ChipSelect({
  value,
  options,
  saving,
  onChange,
  label,
  className,
  footer,
}: {
  value: string;
  options: ChipOption[];
  saving: boolean;
  onChange: (value: string) => void;
  label: string;
  className?: string;
  /** A button under the options, e.g. "Edit list". The list closes first. */
  footer?: { label: string; icon?: React.ReactNode; onClick: () => void };
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [position, setPosition] = useState<React.CSSProperties>(MEASURING);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();

  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = options[selectedIndex] ?? options[0];

  function openList() {
    setActive(Math.max(selectedIndex, 0));
    setPosition(MEASURING);
    setOpen(true);
  }

  function close(focusButton = true) {
    setOpen(false);
    if (focusButton) buttonRef.current?.focus();
  }

  function choose(option: ChipOption) {
    close();
    if (option.value !== value) onChange(option.value);
  }

  // Place the list below the button, or above it when there isn't room, and
  // keep it inside the viewport horizontally.
  useLayoutEffect(() => {
    if (!open) return;
    const button = buttonRef.current!.getBoundingClientRect();
    const popover = popoverRef.current!.getBoundingClientRect();
    const below = window.innerHeight - button.bottom - GAP - EDGE;
    const placeAbove = popover.height > below && button.top > below;
    const left = Math.max(EDGE, Math.min(button.left, window.innerWidth - popover.width - EDGE));
    setPosition({
      left,
      minWidth: button.width,
      ...(placeAbove
        ? { bottom: window.innerHeight - button.top + GAP }
        : { top: button.bottom + GAP }),
    });
    listRef.current!.focus();
  }, [open]);

  // Close on clicks outside, and when the page scrolls or resizes (the list is
  // positioned once, so it would otherwise drift away from the button).
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!buttonRef.current?.contains(target) && !popoverRef.current?.contains(target)) close(false);
    };
    const onScroll = (e: Event) => {
      if (!popoverRef.current?.contains(e.target as Node)) close(false);
    };
    const onResize = () => close(false);
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  useEffect(() => {
    if (open) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [open, active, listId]);

  function onListKeyDown(e: React.KeyboardEvent) {
    const last = options.length - 1;
    const keys: Record<string, () => void> = {
      ArrowDown: () => setActive((i) => Math.min(i + 1, last)),
      ArrowUp: () => setActive((i) => Math.max(i - 1, 0)),
      Home: () => setActive(0),
      End: () => setActive(last),
      Enter: () => choose(options[active]),
      " ": () => choose(options[active]),
    };
    const action = keys[e.key];
    if (!action) return;
    e.preventDefault();
    action();
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-busy={saving}
        title={selected?.label}
        onClick={(e) => {
          // The table row opens the request on click, Enter and Space.
          e.stopPropagation();
          if (open) close();
          else openList();
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (!open && ["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
            e.preventDefault();
            openList();
          }
        }}
        style={selected?.style}
        className={`flex max-w-full cursor-pointer items-center justify-between gap-1.5 rounded-md py-1 pr-1.5 pl-2 text-left text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 ${selected?.className ?? ""} ${saving ? "opacity-60" : ""} ${className ?? ""}`}
      >
        <span className="truncate">{selected?.label}</span>
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 shrink-0 opacity-70">
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.17l3.71-3.94a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06Z"
            clipRule="evenodd"
          />
        </svg>
      </button>

      {open &&
        createPortal(
          // Events from a portal still bubble to React ancestors (the table
          // row), so stop them here.
          <div
            ref={popoverRef}
            style={position}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Escape") close();
            }}
            onBlur={(e) => {
              // Tabbing away (but not into the footer) closes the list.
              const next = e.relatedTarget as Node | null;
              if (!next || (!popoverRef.current?.contains(next) && next !== buttonRef.current)) {
                close(false);
              }
            }}
            className="fixed z-[60] flex max-h-[min(28rem,calc(100vh-1rem))] max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-lg border border-foreground/10 bg-background shadow-lg"
          >
            <ul
              ref={listRef}
              id={listId}
              role="listbox"
              aria-label={label}
              aria-activedescendant={`${listId}-${active}`}
              tabIndex={-1}
              onKeyDown={onListKeyDown}
              className="overflow-y-auto py-1.5 outline-none"
            >
              {options.map((option, i) => (
                <li
                  key={option.value}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={option.value === value}
                  onPointerEnter={() => setActive(i)}
                  onClick={() => choose(option)}
                  className={`flex cursor-pointer items-center justify-between gap-3 px-3 py-1.5 ${i === active ? "bg-foreground/5" : ""}`}
                >
                  <Chip option={option} className="text-sm" />
                  {option.value === value && (
                    <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 shrink-0 text-muted">
                      <path
                        fillRule="evenodd"
                        d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 1.4-1.4L8 12.58l7.3-7.3a1 1 0 0 1 1.4 0Z"
                        clipRule="evenodd"
                      />
                    </svg>
                  )}
                </li>
              ))}
            </ul>
            {footer && (
              <div className="border-t border-foreground/10 px-1.5 py-1.5">
                <button
                  type="button"
                  onClick={() => {
                    close(false);
                    footer.onClick();
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted outline-none hover:bg-foreground/5 hover:text-foreground focus-visible:bg-foreground/5"
                >
                  {footer.icon}
                  {footer.label}
                </button>
              </div>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
