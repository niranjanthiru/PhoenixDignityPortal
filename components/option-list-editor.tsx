"use client";

import { useEffect, useState } from "react";
import {
  CHIP_COLORS,
  CHIP_COLOR_KEYS,
  type ChipColor,
  type ListOption,
} from "@/lib/chip-colors";
import { MAX_OPTION_NAME_LENGTH, type OptionDraft } from "@/lib/option-list";

// Edits an editable dropdown list (statuses, or the delivery list) like a
// sheet dropdown's list: rename, recolour, reorder, add and remove, then save
// everything at once. Items keep their id when renamed, so requests keep them.

type Row = OptionDraft & { key: string };

let nextKey = 0;
const newKey = () => `new-${nextKey++}`;

function colorLabel(color: ChipColor) {
  return color.replace("-", " ");
}

export function OptionListEditor({
  title,
  description,
  options,
  usageCounts,
  withDefault = false,
  removalEffect,
  onSave,
  onClose,
}: {
  title: string;
  description: string;
  options: (ListOption & { isDefault?: boolean })[];
  /** How many requests use each item, by id. */
  usageCounts: ReadonlyMap<number, number>;
  /** Lets one item be starred as the default (exactly one is required). */
  withDefault?: boolean;
  /** What happens to requests using removed items, e.g. "will leave those requests unassigned". */
  removalEffect: string;
  /** Rejects with a message to show if saving fails. */
  onSave: (list: OptionDraft[]) => Promise<void>;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<Row[]>(() =>
    options.map((o) => ({ ...o, key: `id-${o.id}` })),
  );
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  // The row just added, whose input should take focus when it appears.
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Escape cancels. Captured so it doesn't also close the request panel behind.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      if (pickerFor) setPickerFor(null);
      else onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose, pickerFor]);

  const update = (key: string, change: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...change } : r)));

  function addRow(after?: string) {
    // Cycle through the light colours for new items, like Sheets does.
    const color = CHIP_COLOR_KEYS[rows.length % 8];
    const row: Row = { key: newKey(), name: "", color };
    setRows((rs) => {
      const i = after ? rs.findIndex((r) => r.key === after) + 1 : rs.length;
      return [...rs.slice(0, i), row, ...rs.slice(i)];
    });
    setFocusKey(row.key);
  }

  function move(key: string, by: -1 | 1) {
    setRows((rs) => {
      const i = rs.findIndex((r) => r.key === key);
      const j = i + by;
      if (j < 0 || j >= rs.length) return rs;
      const next = [...rs];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  }

  // Empty rows are dropped when saving, like a sheet's dropdown editor.
  const kept = rows.filter((r) => r.name.trim());
  const counts = new Map<string, number>();
  for (const r of kept) {
    const k = r.name.trim().toLowerCase();
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const isDuplicate = (r: Row) => (counts.get(r.name.trim().toLowerCase()) ?? 0) > 1;
  const hasDuplicates = kept.some(isDuplicate);

  const missingDefault = withDefault && kept.length > 0 && !kept.some((r) => r.isDefault);

  const keptIds = new Set(kept.flatMap((r) => (r.id === undefined ? [] : [r.id])));
  const removedInUse = options
    .filter((o) => !keptIds.has(o.id) && (usageCounts.get(o.id) ?? 0) > 0)
    .map((o) => ({ name: o.name, count: usageCounts.get(o.id)! }));

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await onSave(
        kept.map(({ id, name, color, isDefault }) => ({
          id,
          name: name.trim(),
          color,
          ...(withDefault && { isDefault: isDefault === true }),
        })),
      );
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the list. Please try again.");
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="option-editor-title"
        className="relative flex max-h-[90vh] w-full max-w-xl flex-col rounded-xl bg-background shadow-xl"
      >
        <header className="border-b border-foreground/10 px-5 py-4">
          <h3 id="option-editor-title" className="text-lg font-semibold text-black">
            {title}
          </h3>
          <p className="mt-1 text-sm text-muted">{description}</p>
        </header>

        <ol className="flex-1 space-y-2 overflow-y-auto px-5 py-4">
          {rows.map((row, i) => (
            <li key={row.key}>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPickerFor(pickerFor === row.key ? null : row.key)}
                  aria-label={`Colour for ${row.name || "new item"}: ${colorLabel(row.color)}`}
                  aria-expanded={pickerFor === row.key}
                  style={{ backgroundColor: CHIP_COLORS[row.color].background }}
                  className="h-7 w-7 shrink-0 cursor-pointer rounded-full border border-foreground/15 outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />
                <input
                  autoFocus={row.key === focusKey}
                  value={row.name}
                  maxLength={MAX_OPTION_NAME_LENGTH}
                  placeholder="Name"
                  aria-label={`Item ${i + 1}`}
                  aria-invalid={isDuplicate(row)}
                  onChange={(e) => update(row.key, { name: e.target.value })}
                  onKeyDown={(e) => {
                    // Enter adds the next item, as in a sheet's list editor.
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addRow(row.key);
                    }
                  }}
                  className={`min-w-0 flex-1 rounded-lg border px-3 py-1.5 text-sm outline-none focus:border-primary ${isDuplicate(row) ? "border-red-500" : "border-foreground/15"}`}
                />
                {withDefault && (
                  <IconButton
                    label={row.isDefault ? `${row.name || "Item"} is the default` : `Make ${row.name || "item"} the default`}
                    pressed={row.isDefault === true}
                    onClick={() =>
                      setRows((rs) => rs.map((r) => ({ ...r, isDefault: r.key === row.key })))
                    }
                  >
                    {row.isDefault ? (
                      <path className="text-amber-500" fill="currentColor" fillRule="evenodd" d="M10.87 2.83a.95.95 0 0 0-1.74 0L7.4 6.6l-4.13.47a.95.95 0 0 0-.54 1.65l3.05 2.8-.82 4.07a.95.95 0 0 0 1.41 1.02L10 14.6l3.63 2.02a.95.95 0 0 0 1.41-1.02l-.82-4.07 3.05-2.8a.95.95 0 0 0-.54-1.65L12.6 6.6l-1.73-3.77Z" clipRule="evenodd" />
                    ) : (
                      <path fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" d="M10.87 2.83a.95.95 0 0 0-1.74 0L7.4 6.6l-4.13.47a.95.95 0 0 0-.54 1.65l3.05 2.8-.82 4.07a.95.95 0 0 0 1.41 1.02L10 14.6l3.63 2.02a.95.95 0 0 0 1.41-1.02l-.82-4.07 3.05-2.8a.95.95 0 0 0-.54-1.65L12.6 6.6l-1.73-3.77Z" />
                    )}
                  </IconButton>
                )}
                <IconButton label={`Move ${row.name || "item"} up`} disabled={i === 0} onClick={() => move(row.key, -1)}>
                  <path fillRule="evenodd" d="M10 17a.75.75 0 0 1-.75-.75V5.6L5.3 9.7a.75.75 0 1 1-1.1-1.02l5.25-5.5a.75.75 0 0 1 1.1 0l5.25 5.5a.75.75 0 1 1-1.1 1.02l-3.95-4.1v10.65A.75.75 0 0 1 10 17Z" clipRule="evenodd" />
                </IconButton>
                <IconButton label={`Move ${row.name || "item"} down`} disabled={i === rows.length - 1} onClick={() => move(row.key, 1)}>
                  <path fillRule="evenodd" d="M10 3a.75.75 0 0 1 .75.75v10.65l3.95-4.1a.75.75 0 1 1 1.1 1.02l-5.25 5.5a.75.75 0 0 1-1.1 0l-5.25-5.5a.75.75 0 1 1 1.1-1.02l3.95 4.1V3.75A.75.75 0 0 1 10 3Z" clipRule="evenodd" />
                </IconButton>
                <IconButton label={`Remove ${row.name || "item"}`} onClick={() => setRows((rs) => rs.filter((r) => r.key !== row.key))}>
                  <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
                </IconButton>
              </div>

              {isDuplicate(row) && (
                <p className="mt-1 ml-9 text-xs text-red-700">This name is already in the list.</p>
              )}

              {pickerFor === row.key && (
                <div role="group" aria-label="Colours" className="mt-2 ml-9 grid grid-cols-8 gap-1.5">
                  {CHIP_COLOR_KEYS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      aria-label={colorLabel(color)}
                      aria-pressed={row.color === color}
                      title={colorLabel(color)}
                      onClick={() => {
                        update(row.key, { color });
                        setPickerFor(null);
                      }}
                      style={{ backgroundColor: CHIP_COLORS[color].background }}
                      className={`h-6 w-6 cursor-pointer rounded-full border border-foreground/15 outline-none focus-visible:ring-2 focus-visible:ring-primary ${row.color === color ? "ring-2 ring-foreground ring-offset-1" : ""}`}
                    />
                  ))}
                </div>
              )}
            </li>
          ))}
        </ol>

        <footer className="space-y-3 border-t border-foreground/10 px-5 py-4">
          {withDefault && (
            <p className="text-xs text-muted">
              The starred item is the default, shown for requests nobody has set yet.
            </p>
          )}
          {missingDefault && (
            <p className="text-sm text-red-700">Star one item as the default.</p>
          )}
          {removedInUse.length > 0 && (
            <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-900">
              Removing{" "}
              {removedInUse.map((u, i) => (
                <span key={u.name}>
                  {i > 0 && ", "}
                  <strong>{u.name}</strong> ({u.count} {u.count === 1 ? "request" : "requests"})
                </span>
              ))}{" "}
              {removalEffect}.
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => addRow()}
              className="cursor-pointer rounded-lg px-2 py-1.5 text-sm font-medium text-primary hover:bg-primary/5"
            >
              + Add item
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer rounded-lg border border-foreground/15 px-3 py-1.5 text-sm font-medium hover:bg-foreground/5"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={save}
                disabled={saving || hasDuplicates || missingDefault || kept.length === 0}
                className="cursor-pointer rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? "Saving…" : "Done"}
              </button>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}

function IconButton({
  label,
  disabled,
  pressed,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  pressed?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="shrink-0 cursor-pointer rounded-md p-1 text-muted outline-none hover:bg-foreground/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-default disabled:opacity-30"
    >
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
        {children}
      </svg>
    </button>
  );
}
