"use client";

import { useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { MAX_NOTE_LENGTH, type RequestNote } from "@/lib/note-values";

const dateTimeFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

/** "niru@example.com" -> "niru" (the full email is in the tooltip). */
const shortName = (email: string) => email.split("@")[0];

const notesUrl = (requestId: string) => `/api/requests/${encodeURIComponent(requestId)}/notes`;

// Shares an in-flight load, so React Strict Mode running the effect twice in
// development still sends one request.
const pending = new Map<string, Promise<RequestNote[]>>();

function loadNotes(requestId: string) {
  const url = notesUrl(requestId);
  let promise = pending.get(url);
  if (!promise) {
    promise = apiFetch(url)
      .then(async (res) => {
        if (!res.ok) throw new Error(`Request failed (${res.status})`);
        return ((await res.json()) as { notes: RequestNote[] }).notes;
      })
      .finally(() => pending.delete(url));
    pending.set(url, promise);
  }
  return promise;
}

async function errorMessage(res: Response, fallback: string) {
  const body = await res.json().catch(() => null);
  return typeof body?.error === "string" ? body.error : fallback;
}

/**
 * A request's notes: anyone signed in can add one; the author can edit theirs,
 * and the author or an admin can delete one. Mount with `key={requestId}`.
 */
export function RequestNotes({
  requestId,
  onCountChange,
  onEdited,
}: {
  requestId: string;
  /** Called with the new number of notes after one is added or deleted. */
  onCountChange: (count: number) => void;
  /** Called after a note's text is edited. */
  onEdited?: () => void;
}) {
  const [notes, setNotes] = useState<RequestNote[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [draft, setDraft] = useState("");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const listEndRef = useRef<HTMLLIElement>(null);

  useEffect(() => {
    let ignore = false;
    loadNotes(requestId)
      .then((loaded) => !ignore && setNotes(loaded))
      .catch(() => !ignore && setLoadFailed(true));
    return () => {
      ignore = true;
    };
  }, [requestId]);

  function retry() {
    setLoadFailed(false);
    loadNotes(requestId)
      .then(setNotes)
      .catch(() => setLoadFailed(true));
  }

  async function add() {
    const body = draft.trim();
    if (!body || adding || !notes) return;
    setAdding(true);
    setAddError(null);
    try {
      const res = await apiFetch(notesUrl(requestId), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body }),
      });
      if (!res.ok) throw new Error(await errorMessage(res, "Couldn't save the note."));
      const { note } = (await res.json()) as { note: RequestNote };
      const next = [...notes, note];
      setNotes(next);
      onCountChange(next.length);
      setDraft("");
      requestAnimationFrame(() => listEndRef.current?.scrollIntoView({ block: "nearest" }));
    } catch (e) {
      setAddError(e instanceof Error ? e.message : "Couldn't save the note.");
    } finally {
      setAdding(false);
    }
  }

  function replace(note: RequestNote) {
    setNotes((list) => list?.map((n) => (n.id === note.id ? note : n)) ?? list);
    onEdited?.();
  }

  function remove(id: number) {
    if (!notes) return;
    const next = notes.filter((n) => n.id !== id);
    setNotes(next);
    onCountChange(next.length);
  }

  const tooLong = draft.trim().length > MAX_NOTE_LENGTH;

  return (
    <section aria-labelledby="notes-heading" className="mb-2 border-b border-foreground/10 pb-4">
      <h4 id="notes-heading" className="text-xs font-medium text-muted">
        Notes{notes && notes.length > 0 && <span className="tabular-nums"> · {notes.length}</span>}
      </h4>

      {loadFailed && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          Couldn&apos;t load the notes.{" "}
          <button type="button" onClick={retry} className="cursor-pointer font-medium underline underline-offset-2">
            Try again
          </button>
        </p>
      )}
      {!notes && !loadFailed && <div className="mt-2 h-12 animate-pulse rounded-lg bg-foreground/10" />}

      {notes && notes.length > 0 && (
        <ul className="mt-2 space-y-2">
          {notes.map((note) => (
            <NoteItem
              key={note.id}
              requestId={requestId}
              note={note}
              onSaved={replace}
              onDeleted={() => remove(note.id)}
            />
          ))}
          <li ref={listEndRef} aria-hidden="true" />
        </ul>
      )}

      {notes && (
        <form
          className="mt-3"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <label htmlFor="new-note" className="sr-only">
            Add a note
          </label>
          <textarea
            id="new-note"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                add();
              }
              // Escape clears a draft instead of closing the panel and losing it.
              if (e.key === "Escape" && draft) {
                e.stopPropagation();
                setDraft("");
              }
            }}
            rows={2}
            placeholder={notes.length ? "Add a note…" : "No notes yet. Add one…"}
            className="block w-full resize-y rounded-lg border border-foreground/15 bg-transparent px-3 py-2 text-sm outline-none focus:border-primary"
          />
          <div className="mt-2 flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
            {addError && (
              <p role="alert" className="mr-auto text-xs text-red-700">
                {addError}
              </p>
            )}
            {tooLong && (
              <p className="mr-auto text-xs text-red-700">
                {draft.trim().length.toLocaleString("en-US")} / {MAX_NOTE_LENGTH.toLocaleString("en-US")} characters
              </p>
            )}
            <span className="hidden text-xs text-muted sm:inline">⌘/Ctrl + Enter</span>
            <button
              type="submit"
              disabled={!draft.trim() || tooLong || adding}
              className="cursor-pointer rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-white hover:opacity-90 disabled:cursor-default disabled:opacity-40"
            >
              {adding ? "Saving…" : "Add note"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

function NoteItem({
  requestId,
  note,
  onSaved,
  onDeleted,
}: {
  requestId: string;
  note: RequestNote;
  onSaved: (note: RequestNote) => void;
  onDeleted: () => void;
}) {
  const [mode, setMode] = useState<"view" | "edit" | "confirm-delete">("view");
  const [text, setText] = useState(note.body);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const url = `${notesUrl(requestId)}/${note.id}`;

  async function save() {
    const body = text.trim();
    if (!body || busy) return;
    if (body === note.body) return setMode("view");
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body }),
      });
      if (!res.ok) throw new Error(await errorMessage(res, "Couldn't save your changes."));
      onSaved(((await res.json()) as { note: RequestNote }).note);
      setMode("view");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save your changes.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch(url, { method: "DELETE" });
      // Already gone (someone else deleted it) counts as deleted.
      if (!res.ok && res.status !== 404) throw new Error(await errorMessage(res, "Couldn't delete the note."));
      onDeleted();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't delete the note.");
      setBusy(false);
    }
  }

  function cancelEdit() {
    setText(note.body);
    setError(null);
    setMode("view");
  }

  const tooLong = text.trim().length > MAX_NOTE_LENGTH;

  return (
    <li className="group rounded-lg bg-surface px-3 py-2">
      <div className="flex items-baseline gap-2 text-xs text-muted">
        <span className="font-medium text-foreground" title={note.createdBy}>
          {note.mine ? "You" : shortName(note.createdBy)}
        </span>
        <time dateTime={note.createdAt}>{dateTimeFormat.format(new Date(note.createdAt))}</time>
        {note.updatedAt && (
          <span title={`Edited ${dateTimeFormat.format(new Date(note.updatedAt))}`}>(edited)</span>
        )}
        {mode === "view" && (note.mine || note.canDelete) && (
          <span className="ml-auto flex gap-1 sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
            {note.mine && (
              <button
                type="button"
                onClick={() => setMode("edit")}
                className="cursor-pointer rounded px-1.5 py-0.5 hover:bg-foreground/5 hover:text-foreground"
              >
                Edit
              </button>
            )}
            <button
              type="button"
              onClick={() => setMode("confirm-delete")}
              className="cursor-pointer rounded px-1.5 py-0.5 hover:bg-red-500/10 hover:text-red-700"
            >
              Delete
            </button>
          </span>
        )}
      </div>

      {mode === "edit" ? (
        <div className="mt-1.5">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                save();
              }
              // Escape cancels the edit, not the whole panel.
              if (e.key === "Escape") {
                e.stopPropagation();
                cancelEdit();
              }
            }}
            autoFocus
            rows={Math.min(8, Math.max(2, text.split("\n").length))}
            aria-label="Edit note"
            className="block w-full resize-y rounded-md border border-foreground/15 bg-background px-2.5 py-1.5 text-sm outline-none focus:border-primary"
          />
          <div className="mt-1.5 flex items-center justify-end gap-2">
            {tooLong && <p className="mr-auto text-xs text-red-700">Too long</p>}
            <button
              type="button"
              onClick={cancelEdit}
              className="cursor-pointer rounded-md px-2 py-1 text-xs font-medium text-muted hover:bg-foreground/5"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={save}
              disabled={!text.trim() || tooLong || busy}
              className="cursor-pointer rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-white hover:opacity-90 disabled:cursor-default disabled:opacity-40"
            >
              {busy ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
      ) : (
        <p className="mt-1 whitespace-pre-wrap break-words text-sm">{note.body}</p>
      )}

      {mode === "confirm-delete" && (
        <div role="alertdialog" aria-label="Delete this note?" className="mt-2 flex items-center justify-end gap-2 text-xs">
          <span className="mr-auto text-muted">Delete this note?</span>
          <button
            type="button"
            onClick={() => setMode("view")}
            autoFocus
            className="cursor-pointer rounded-md px-2 py-1 font-medium text-muted hover:bg-foreground/5"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={remove}
            disabled={busy}
            className="cursor-pointer rounded-md bg-red-600 px-2.5 py-1 font-medium text-white hover:opacity-90 disabled:opacity-50"
          >
            {busy ? "Deleting…" : "Delete"}
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-1.5 text-xs text-red-700">
          {error}
        </p>
      )}
    </li>
  );
}
