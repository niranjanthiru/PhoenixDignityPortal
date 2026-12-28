"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import type { CareRequestDetail, CareRequestSummary } from "@/lib/care-requests";
import { AddressMap, isMappableAddress } from "@/components/address-map";
import { AssigneeSelect } from "@/components/assignee-select";
import { DateRangeMenu } from "@/components/date-range-menu";
import { FilterMenu, type FilterOption } from "@/components/filter-menu";
import { OptionListEditor } from "@/components/option-list-editor";
import { PrintRequests } from "@/components/print-requests";
import { PrintedSelect } from "@/components/printed-select";
import { RequestHistory } from "@/components/request-history";
import { RequestNotes } from "@/components/request-notes";
import { ARCHIVE_ICON, SelectionBar } from "@/components/selection-bar";
import { StatusSelect } from "@/components/status-select";
import type { Assignee } from "@/lib/assignee-values";
import type { OptionDraft } from "@/lib/option-list";
import type { RequestStatusOption } from "@/lib/request-status-values";
import { CHIP_COLORS } from "@/lib/chip-colors";
import { mapsSearchUrl } from "@/lib/maps";
import { ALL_DATES, defaultDateRange, isAllDates, rangePhrase } from "@/lib/date-range";
import {
  DEFAULT_SORT,
  NO_FILTERS,
  SORT_LABELS,
  activeFilterCount,
  english,
  firstPackageValue,
  firstSortDir,
  printedValue,
  receiveMethods,
  viewRequests,
  type Filters,
  type Sort,
  type SortKey,
} from "@/lib/request-view";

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

// Same in-flight sharing for the two editable lists.
let pendingAssignees: Promise<{ assignees: Assignee[] }> | null = null;
let pendingStatuses: Promise<{ statuses: RequestStatusOption[] }> | null = null;

function loadAssignees() {
  pendingAssignees ??= getJson<{ assignees: Assignee[] }>("/api/assignees").finally(() => {
    pendingAssignees = null;
  });
  return pendingAssignees;
}

function loadStatuses() {
  pendingStatuses ??= getJson<{ statuses: RequestStatusOption[] }>("/api/statuses").finally(() => {
    pendingStatuses = null;
  });
  return pendingStatuses;
}

/** Saves an editable list and returns the saved version, or throws the server's message. */
async function putList<T>(url: string, key: string, list: OptionDraft[]): Promise<T[]> {
  const res = await apiFetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ [key]: list }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error ?? "Couldn't save the list. Please try again.");
  return body[key];
}

type Selected = { id: string; detail: CareRequestDetail | null; error: boolean };

/** The fields a request's PATCH can change. */
type RequestChange =
  | { statusId: number }
  | { assigneeId: number | null }
  | { printed: boolean }
  | { archived: boolean };

// Everything a save can change, so a failed save can put it all back.
const SAVED_FIELDS = [
  "statusId",
  "statusUpdatedAt",
  "statusUpdatedBy",
  "assigneeId",
  "assignmentUpdatedAt",
  "assignmentUpdatedBy",
  "printedAt",
  "printedBy",
  "archivedAt",
  "archivedBy",
] as const;

/** The main list, or the requests someone archived. */
type View = "active" | "archived";

/** What the last archive/unarchive did, for its Undo. */
type ArchiveNotice = { ids: string[]; archived: boolean };

export function CareRequests() {
  const [requests, setRequests] = useState<CareRequestSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<Filters>(() => ({ ...NO_FILTERS, dates: defaultDateRange() }));
  const [sort, setSort] = useState<Sort>(DEFAULT_SORT);
  // Selected request ids. Kept while filtering, so a selection can be built up
  // across several searches.
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [selected, setSelected] = useState<Selected | null>(null);
  const [savingIds, setSavingIds] = useState<ReadonlySet<string>>(new Set());
  const [saveError, setSaveError] = useState<{ id: string; name: string } | null>(null);
  const [printMarkError, setPrintMarkError] = useState(false);
  const [view, setView] = useState<View>("active");
  const [archiveNotice, setArchiveNotice] = useState<ArchiveNotice | null>(null);
  const [archiveError, setArchiveError] = useState(false);
  // The requests being printed, from the selection bar or a request's details.
  const [printJob, setPrintJob] = useState<CareRequestDetail[] | null>(null);
  // Stable, so the print view doesn't reopen the print dialog on re-renders.
  const donePrinting = useCallback(() => setPrintJob(null), []);
  const [assignees, setAssignees] = useState<Assignee[] | null>(null);
  const [statuses, setStatuses] = useState<RequestStatusOption[] | null>(null);
  const [editingList, setEditingList] = useState<"statuses" | "assignees" | null>(null);
  // The request whose details should be shown; responses for any other request
  // (from clicking quickly between rows) are ignored.
  const openId = useRef<string | null>(null);

  useEffect(() => {
    loadRequests()
      .then((data) => setRequests(data.requests))
      .catch(() => setError("Couldn't load care package requests. Please refresh to try again."));
    loadAssignees()
      .then((data) => setAssignees(data.assignees))
      .catch(() => setError("Couldn't load the delivery list. Please refresh to try again."));
    loadStatuses()
      .then((data) => setStatuses(data.statuses))
      .catch(() => setError("Couldn't load the status list. Please refresh to try again."));
  }, []);

  // Fetched from the click itself rather than an effect, so each click sends
  // exactly one request.
  function openRequest(id: string) {
    openId.current = id;
    setSelected({ id, detail: null, error: false });
    getJson<CareRequestDetail>(`/api/requests/${encodeURIComponent(id)}`)
      .then((detail) => {
        if (openId.current === id) setSelected({ id, detail, error: false });
      })
      .catch(() => {
        if (openId.current === id) setSelected({ id, detail: null, error: true });
      });
  }

  // Shows a status or assignment change straight away and goes back if saving
  // fails. A request only has one save in flight, so responses can't arrive out
  // of order.
  async function updateRequest(id: string, change: RequestChange) {
    const previous = requests?.find((r) => r.id === id);
    if (!previous || savingIds.has(id)) return;

    const apply = (info: Partial<CareRequestSummary>) => {
      setRequests((list) => list?.map((r) => (r.id === id ? { ...r, ...info } : r)) ?? list);
      setSelected((s) => (s?.detail?.id === id ? { ...s, detail: { ...s.detail, ...info } } : s));
    };

    setSaveError(null);
    setSavingIds((ids) => new Set(ids).add(id));
    // Shown straight away; "printed" becomes a timestamp the server confirms.
    apply(
      "printed" in change
        ? { printedAt: change.printed ? new Date().toISOString() : null, printedBy: null }
        : "archived" in change
          ? { archivedAt: change.archived ? new Date().toISOString() : null, archivedBy: null }
          : change,
    );
    try {
      const res = await apiFetch(`/api/requests/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(change),
      });
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const saved: Partial<CareRequestSummary> = await res.json();
      delete saved.id;
      apply(saved);
    } catch {
      apply(Object.fromEntries(SAVED_FIELDS.map((f) => [f, previous[f]])));
      setSaveError({ id, name: previous.name });
    } finally {
      setSavingIds((ids) => {
        const next = new Set(ids);
        next.delete(id);
        return next;
      });
    }
  }

  // Applies a change to every loaded request, including the open one.
  function updateAll(change: (r: CareRequestSummary) => CareRequestSummary) {
    setRequests((list) => list?.map(change) ?? list);
    setSelected((s) => (s?.detail ? { ...s, detail: change(s.detail) as CareRequestDetail } : s));
  }

  async function saveStatuses(list: OptionDraft[]) {
    const saved = await putList<RequestStatusOption>("/api/statuses", "statuses", list);
    setStatuses(saved);
    // Requests on a removed status went back to the default (the server dropped
    // their saved status), and requests on the default follow it if it moved.
    const ids = new Set(saved.map((s) => s.id));
    const defaultId = saved.find((s) => s.isDefault)?.id ?? null;
    updateAll((r) =>
      r.statusUpdatedAt === null || r.statusId === null || !ids.has(r.statusId)
        ? { ...r, statusId: defaultId, statusUpdatedAt: null, statusUpdatedBy: null }
        : r,
    );
  }

  // Browsers don't say whether the print dialog was printed or cancelled, so
  // requests are marked as printed when it opens (and can be unmarked by hand).
  function printRequests(list: CareRequestDetail[]) {
    if (list.length === 0) return;
    setPrintJob(list);
    markPrinted(list.map((r) => r.id));
  }

  // Marks printed requests (shown straight away, put back if saving fails).
  async function markPrinted(ids: string[]) {
    const printing = new Set(ids);
    const before = new Map(
      (requests ?? []).filter((r) => printing.has(r.id)).map((r) => [r.id, [r.printedAt, r.printedBy]]),
    );
    const now = new Date().toISOString();
    setPrintMarkError(false);
    updateAll((r) => (printing.has(r.id) ? { ...r, printedAt: now, printedBy: null } : r));
    try {
      const res = await apiFetch("/api/requests/printed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const saved = new Map(
        ((await res.json()).printed as { id: string; printedAt: string; printedBy: string }[]).map(
          (p) => [p.id, p],
        ),
      );
      updateAll((r) => {
        const p = saved.get(r.id);
        return p ? { ...r, printedAt: p.printedAt, printedBy: p.printedBy } : r;
      });
    } catch {
      updateAll((r) => {
        const b = before.get(r.id);
        return b ? { ...r, printedAt: b[0], printedBy: b[1] } : r;
      });
      setPrintMarkError(true);
    }
  }

  // Archives requests (or puts them back), shown straight away and put back if
  // saving fails. They leave the current view, so they're also deselected.
  async function setArchived(ids: string[], archived: boolean) {
    if (ids.length === 0) return;
    const changing = new Set(ids);
    const before = new Map(
      (requests ?? []).filter((r) => changing.has(r.id)).map((r) => [r.id, [r.archivedAt, r.archivedBy]]),
    );
    const now = new Date().toISOString();
    setArchiveError(false);
    setArchiveNotice({ ids, archived });
    setSelectedIds((selected) => new Set([...selected].filter((id) => !changing.has(id))));
    updateAll((r) =>
      changing.has(r.id)
        ? { ...r, archivedAt: archived ? (r.archivedAt ?? now) : null, archivedBy: archived ? r.archivedBy : null }
        : r,
    );
    try {
      const res = await apiFetch("/api/requests/archived", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids, archived }),
      });
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const saved = new Map(
        ((await res.json()).requests as { id: string; archivedAt: string | null; archivedBy: string | null }[]).map(
          (a) => [a.id, a],
        ),
      );
      updateAll((r) => {
        const a = saved.get(r.id);
        return a ? { ...r, archivedAt: a.archivedAt, archivedBy: a.archivedBy } : r;
      });
    } catch {
      updateAll((r) => {
        const b = before.get(r.id);
        return b ? { ...r, archivedAt: b[0], archivedBy: b[1] } : r;
      });
      setArchiveNotice(null);
      setArchiveError(true);
    }
  }

  function switchView(next: View) {
    if (next === view) return;
    setView(next);
    // A selection only makes sense within one view.
    setSelectedIds(new Set());
    setArchiveNotice(null);
  }

  async function saveAssignees(list: OptionDraft[]) {
    const saved = await putList<Assignee>("/api/assignees", "assignees", list);
    setAssignees(saved);
    // Removed people's requests were unassigned by the server.
    const ids = new Set(saved.map((a) => a.id));
    const unassign = (r: CareRequestSummary) =>
      r.assigneeId !== null && !ids.has(r.assigneeId)
        ? { ...r, assigneeId: null, assignmentUpdatedAt: null, assignmentUpdatedBy: null }
        : r;
    updateAll(unassign);
  }

  // How many requests use each status / person, for the editors' warnings.
  // Requests on the default status are left out: removing it doesn't change them.
  const { statusCounts, assignedCounts } = useMemo(() => {
    const statusCounts = new Map<number, number>();
    const assignedCounts = new Map<number, number>();
    for (const r of requests ?? []) {
      if (r.statusId !== null && r.statusUpdatedAt !== null) {
        statusCounts.set(r.statusId, (statusCounts.get(r.statusId) ?? 0) + 1);
      }
      if (r.assigneeId !== null) assignedCounts.set(r.assigneeId, (assignedCounts.get(r.assigneeId) ?? 0) + 1);
    }
    return { statusCounts, assignedCounts };
  }, [requests]);

  const closeRequest = useCallback(() => {
    openId.current = null;
    setSelected(null);
  }, []);

  // The requests in the current view (active or archived), before filtering.
  const inView = useMemo(
    () => (requests ?? []).filter((r) => (r.archivedAt !== null) === (view === "archived")),
    [requests, view],
  );
  const archivedCount = useMemo(() => (requests ?? []).filter((r) => r.archivedAt !== null).length, [requests]);

  const filtered = useMemo(
    () => viewRequests(inView, { query, filters, sort, statuses, assignees }),
    [inView, query, filters, sort, statuses, assignees],
  );

  // Filter menu options, with how many requests have each value.
  const filterOptions = useMemo(() => {
    const count = (key: (r: CareRequestSummary) => string[]) => {
      const counts = new Map<string, number>();
      for (const r of inView) {
        for (const v of key(r)) counts.set(v, (counts.get(v) ?? 0) + 1);
      }
      return counts;
    };
    const statusCount = count((r) => [String(r.statusId)]);
    const assigneeCount = count((r) => [r.assigneeId === null ? "" : String(r.assigneeId)]);
    const methodCount = count(receiveMethods);
    const firstCount = count((r) => [firstPackageValue(r)]);
    const printedCount = count((r) => [printedValue(r)]);
    const plain = (value: string, label: string, n: number): FilterOption => ({
      value,
      label,
      count: n,
      className: "bg-foreground/5 text-foreground",
    });

    return {
      status: (statuses ?? []).map((s) => ({
        value: String(s.id),
        label: s.name,
        style: CHIP_COLORS[s.color],
        count: statusCount.get(String(s.id)) ?? 0,
      })),
      assignee: [
        {
          value: "",
          label: "Unassigned",
          className: "border border-dashed border-foreground/25 text-muted",
          count: assigneeCount.get("") ?? 0,
        },
        ...(assignees ?? []).map((a) => ({
          value: String(a.id),
          label: a.name,
          style: CHIP_COLORS[a.color],
          count: assigneeCount.get(String(a.id)) ?? 0,
        })),
      ],
      // Free-text answers ("Pickup at …") appear once; only offer real choices.
      receiveBy: [...methodCount]
        .filter(([, n]) => n > 1)
        .sort((a, b) => b[1] - a[1])
        .map(([m, n]) => plain(m, m, n)),
      firstPackage: ["Yes", "No", ""]
        .filter((v) => firstCount.has(v))
        .map((v) => plain(v, v || "Not answered", firstCount.get(v)!)),
      printed: [
        { value: "yes", label: "Printed", style: CHIP_COLORS.green, count: printedCount.get("yes") ?? 0 },
        {
          value: "no",
          label: "Not printed",
          className: "border border-dashed border-foreground/25 text-muted",
          count: printedCount.get("no") ?? 0,
        },
      ],
    };
  }, [inView, statuses, assignees]);

  const setFilter = (key: keyof Filters) => (values: string[]) =>
    setFilters((f) => ({ ...f, [key]: values }));

  function sortBy(key: SortKey) {
    setSort((s) =>
      s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: firstSortDir(key) },
    );
  }

  const narrowed = query.trim() !== "" || activeFilterCount(filters) > 0;

  // Selected requests in table order (all of them, including filtered-out ones).
  const selectedRequests = useMemo(() => {
    if (selectedIds.size === 0) return [];
    const shown = filtered.filter((r) => selectedIds.has(r.id));
    const hidden = (requests ?? []).filter(
      (r) => selectedIds.has(r.id) && !shown.includes(r),
    );
    return [...shown, ...hidden];
  }, [selectedIds, filtered, requests]);
  const shownSelected = filtered.filter((r) => selectedIds.has(r.id)).length;

  function toggleSelected(id: string) {
    setSelectedIds((ids) => {
      const next = new Set(ids);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // The header checkbox selects (or clears) the rows currently shown.
  function toggleAllShown() {
    setSelectedIds((ids) => {
      const next = new Set(ids);
      const allShown = filtered.every((r) => ids.has(r.id));
      for (const r of filtered) {
        if (allShown) next.delete(r.id);
        else next.add(r.id);
      }
      return next;
    });
  }

  return (
    // Extra bottom padding while the selection bar floats over the last rows.
    <section className={`mx-auto w-full max-w-7xl px-4 pt-8 sm:px-6 ${selectedIds.size > 0 ? "pb-28" : "pb-8"}`}>
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-black">Care package requests</h2>
        <p className="mt-1 text-sm text-muted" aria-live="polite">
          {requests
            ? `${narrowed ? `${filtered.length} of ${inView.length}` : inView.length} ${view === "archived" ? "archived " : ""}${!narrowed && inView.length === 1 ? "request" : "requests"} · sorted by ${SORT_LABELS[sort.key].toLowerCase()}, ${sortDirectionLabel(sort)}`
            : "Loading…"}
        </p>
      </div>

      <div role="tablist" aria-label="Which requests" className="mt-5 inline-flex rounded-lg bg-foreground/5 p-1 text-sm">
        {(["active", "archived"] as const).map((v) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={view === v}
            onClick={() => switchView(v)}
            className={`flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 font-medium ${view === v ? "bg-background text-foreground shadow-sm" : "text-muted hover:text-foreground"}`}
          >
            {v === "active" ? "Active" : "Archived"}
            {requests && (
              <span className="rounded-full bg-foreground/10 px-1.5 text-xs tabular-nums">
                {v === "active" ? requests.length - archivedCount : archivedCount}
              </span>
            )}
          </button>
        ))}
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search name, address, phone…"
          aria-label="Search requests"
          className="w-full rounded-lg border border-foreground/15 bg-transparent px-3 py-2 text-sm outline-none focus:border-primary sm:w-72"
        />
        <DateRangeMenu value={filters.dates} onChange={(dates) => setFilters((f) => ({ ...f, dates }))} />
        <FilterMenu label="Status" options={filterOptions.status} selected={filters.status} onChange={setFilter("status")} />
        <FilterMenu label="Delivery" options={filterOptions.assignee} selected={filters.assignee} onChange={setFilter("assignee")} />
        <FilterMenu label="Receive by" options={filterOptions.receiveBy} selected={filters.receiveBy} onChange={setFilter("receiveBy")} />
        <FilterMenu label="First package" options={filterOptions.firstPackage} selected={filters.firstPackage} onChange={setFilter("firstPackage")} />
        <FilterMenu label="Printed" options={filterOptions.printed} selected={filters.printed} onChange={setFilter("printed")} />
        {/* Column headers sort on wider screens; phones hide most columns. */}
        <label className="flex items-center gap-2 text-sm sm:hidden">
          <span className="text-muted">Sort</span>
          <select
            value={`${sort.key}:${sort.dir}`}
            onChange={(e) => {
              const [key, dir] = e.target.value.split(":") as [SortKey, Sort["dir"]];
              setSort({ key, dir });
            }}
            className="rounded-lg border border-foreground/15 bg-background px-2 py-2 text-sm"
          >
            {(Object.keys(SORT_LABELS) as SortKey[]).flatMap((key) =>
              (["asc", "desc"] as const).map((dir) => (
                <option key={`${key}:${dir}`} value={`${key}:${dir}`}>
                  {SORT_LABELS[key]}, {sortDirectionLabel({ key, dir })}
                </option>
              )),
            )}
          </select>
        </label>
        {narrowed && (
          <button
            type="button"
            onClick={() => {
              setFilters(NO_FILTERS);
              setQuery("");
            }}
            className="cursor-pointer rounded-lg px-2 py-2 text-sm font-medium text-primary hover:bg-primary/5"
          >
            Clear all
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-6 rounded-lg bg-red-500/10 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {printMarkError && (
        <p role="alert" className="mt-6 rounded-lg bg-red-500/10 px-4 py-3 text-sm text-red-700">
          Couldn&apos;t record that those requests were printed. Mark them as printed from each
          request&apos;s details, or print them again.
        </p>
      )}

      {archiveNotice && (
        <p role="status" className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-foreground/5 px-4 py-3 text-sm">
          <span>
            {archiveNotice.archived ? "Archived" : "Moved back to the main list:"} {archiveNotice.ids.length}{" "}
            {archiveNotice.ids.length === 1 ? "request" : "requests"}
            {archiveNotice.archived && <span className="text-muted"> · find them under Archived</span>}.
          </span>
          <button
            type="button"
            onClick={() => setArchived(archiveNotice.ids, !archiveNotice.archived).then(() => setArchiveNotice(null))}
            className="cursor-pointer font-medium text-primary hover:underline"
          >
            Undo
          </button>
          <button
            type="button"
            onClick={() => setArchiveNotice(null)}
            aria-label="Dismiss"
            className="ml-auto cursor-pointer rounded px-1.5 text-muted hover:bg-foreground/10 hover:text-foreground"
          >
            ×
          </button>
        </p>
      )}

      {archiveError && (
        <p role="alert" className="mt-6 rounded-lg bg-red-500/10 px-4 py-3 text-sm text-red-700">
          Couldn&apos;t save that change to the archive, so nothing was moved. Try again.
        </p>
      )}

      {saveError && (
        <SaveErrorMessage name={saveError.name} className="mt-6 rounded-lg bg-red-500/10 px-4 py-3" />
      )}

      {!error && (
        <div className="mt-6 overflow-x-auto rounded-xl border border-foreground/10">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface text-xs uppercase tracking-wide text-muted">
              {/* Status comes right after the name so it's never pushed off-screen;
                  the other columns appear as the screen gets wider. */}
              <tr>
                <th className="w-10 py-3 pr-1 pl-4">
                  <Checkbox
                    label={shownSelected === filtered.length ? "Clear selection of shown requests" : "Select all shown requests"}
                    checked={filtered.length > 0 && shownSelected === filtered.length}
                    indeterminate={shownSelected > 0 && shownSelected < filtered.length}
                    disabled={filtered.length === 0}
                    onChange={toggleAllShown}
                  />
                </th>
                <SortHeader sortKey="submitted" sort={sort} onSort={sortBy} className="hidden sm:table-cell" />
                <SortHeader sortKey="name" sort={sort} onSort={sortBy} />
                <th className="hidden px-3 py-3 font-medium md:table-cell">Address</th>
                <SortHeader sortKey="status" sort={sort} onSort={sortBy} />
                <SortHeader sortKey="assignee" sort={sort} onSort={sortBy} className="hidden sm:table-cell" />
                <SortHeader sortKey="receiveBy" sort={sort} onSort={sortBy} className="hidden md:table-cell" />
                <SortHeader sortKey="household" sort={sort} onSort={sortBy} className="hidden lg:table-cell" />
                <th className="hidden px-3 py-3 font-medium lg:table-cell">Phone</th>
                <th className="hidden px-3 py-3 font-medium xl:table-cell">Housing</th>
                <th className="hidden px-3 py-3 font-medium xl:table-cell">First?</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-foreground/10">
              {!requests &&
                Array.from({ length: 6 }, (_, i) => (
                  <tr key={i}>
                    <td colSpan={11} className="px-4 py-3">
                      <div className="h-4 animate-pulse rounded bg-foreground/10" />
                    </td>
                  </tr>
                ))}
              {requests && filtered.length === 0 && (
                <tr>
                  <td colSpan={11} className="px-4 py-10 text-center text-muted">
                    {inView.length === 0 ? (
                      view === "archived" ? (
                        <>Nothing is archived. Select requests and choose Archive to move them here.</>
                      ) : (
                        <>Every request is archived.</>
                      )
                    ) : query.trim() === "" && activeFilterCount(filters) === 1 && !isAllDates(filters.dates) ? (
                      <>No requests were submitted {rangePhrase(filters.dates)}.</>
                    ) : (
                      <>
                        No requests match {query.trim() ? `“${query.trim()}”` : "these filters"}
                        {query.trim() && activeFilterCount(filters) > 0 ? " with these filters" : ""}.
                      </>
                    )}
                    {inView.length > 0 && !isAllDates(filters.dates) && (
                      <>
                        {" "}
                        <button
                          type="button"
                          onClick={() => setFilters((f) => ({ ...f, dates: ALL_DATES }))}
                          className="cursor-pointer font-medium text-primary underline-offset-2 hover:underline"
                        >
                          Show all dates
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              )}
              {filtered.map((r) => (
                <tr
                  key={r.id}
                  tabIndex={0}
                  onClick={() => openRequest(r.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      openRequest(r.id);
                    }
                  }}
                  aria-selected={selectedIds.has(r.id)}
                  className={`cursor-pointer outline-none hover:bg-primary/5 focus-visible:bg-primary/10 ${selectedIds.has(r.id) ? "bg-primary/[0.07]" : ""}`}
                >
                  <td className="w-10 py-3 pr-1 pl-4">
                    <Checkbox
                      label={`Select ${r.name || "this request"}`}
                      checked={selectedIds.has(r.id)}
                      onChange={() => toggleSelected(r.id)}
                    />
                  </td>
                  <td className="hidden whitespace-nowrap px-3 py-3 text-muted sm:table-cell">{formatDate(r.submittedAt)}</td>
                  <td className="px-3 py-3">
                    <span className="font-medium">{r.name || "—"}</span>
                    {r.printedAt && (
                      <span
                        title={`Printed ${formatDate(r.printedAt, true)}${r.printedBy ? ` by ${r.printedBy}` : ""}`}
                        style={CHIP_COLORS.green}
                        className="ml-2 inline-flex items-center gap-1 rounded px-1.5 py-px align-middle text-[11px] font-medium"
                      >
                        <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-3 w-3">
                          <path fillRule="evenodd" d="M5 2.75C5 1.78 5.78 1 6.75 1h6.5c.97 0 1.75.78 1.75 1.75v3.55l.3.04c1.54.2 2.7 1.51 2.7 3.06v4.85c0 .97-.78 1.75-1.75 1.75H15v1.25c0 .97-.78 1.75-1.75 1.75h-6.5C5.78 19 5 18.22 5 17.25V16H3.75C2.78 16 2 15.22 2 14.25V9.4c0-1.55 1.16-2.86 2.7-3.06l.3-.04V2.75ZM13.5 6.13V2.75a.25.25 0 0 0-.25-.25h-6.5a.25.25 0 0 0-.25.25v3.38a41.3 41.3 0 0 1 7 0Zm-7 6.12v5c0 .14.11.25.25.25h6.5c.14 0 .25-.11.25-.25v-5a.25.25 0 0 0-.25-.25h-6.5a.25.25 0 0 0-.25.25Z" clipRule="evenodd" />
                        </svg>
                        Printed
                      </span>
                    )}
                    {r.noteCount > 0 && (
                      <span
                        title={`${r.noteCount} ${r.noteCount === 1 ? "note" : "notes"}`}
                        className="ml-2 inline-flex items-center gap-0.5 align-middle text-xs text-muted tabular-nums"
                      >
                        <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5">
                          <path fillRule="evenodd" d="M10 2c-2.24 0-4.44.18-6.6.53A2.75 2.75 0 0 0 1 5.26v5.48a2.75 2.75 0 0 0 2.4 2.73c.53.07 1.07.13 1.6.19v3.59a.75.75 0 0 0 1.28.53l3.59-3.59c.03-.03.07-.05.12-.05 1.7-.05 3.37-.2 5.01-.42A2.75 2.75 0 0 0 19 10.74V5.26a2.75 2.75 0 0 0-2.4-2.73A41.6 41.6 0 0 0 10 2Z" clipRule="evenodd" />
                        </svg>
                        {r.noteCount}
                        <span className="sr-only"> {r.noteCount === 1 ? "note" : "notes"}</span>
                      </span>
                    )}
                    {/* The Submitted column is hidden on phones. */}
                    <span className="block text-xs text-muted sm:hidden">{formatDate(r.submittedAt)}</span>
                    {/* The Address column is hidden on narrow screens. */}
                    {r.address && (
                      <AddressLink address={r.address} className="line-clamp-2 max-w-[9.5rem] text-xs md:hidden" />
                    )}
                  </td>
                  <td className="hidden px-3 py-3 md:table-cell">
                    {r.address ? (
                      <AddressLink address={r.address} className="line-clamp-2 max-w-[16rem]" />
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-3 py-3">
                    <StatusSelect
                      value={r.statusId}
                      statuses={statuses}
                      saving={savingIds.has(r.id)}
                      onChange={(statusId) => updateRequest(r.id, { statusId })}
                      onEditList={() => setEditingList("statuses")}
                      label={`Status for ${r.name || "this request"}`}
                      className="w-full sm:w-auto"
                    />
                  </td>
                  <td className="hidden px-3 py-3 sm:table-cell">
                    <AssigneeSelect
                      value={r.assigneeId}
                      assignees={assignees}
                      saving={savingIds.has(r.id)}
                      onChange={(assigneeId) => updateRequest(r.id, { assigneeId })}
                      onEditList={() => setEditingList("assignees")}
                      label={`Delivery assigned to, for ${r.name || "this request"}`}
                    />
                  </td>
                  <td className="hidden px-3 py-3 md:table-cell">{english(r.delivery) || "—"}</td>
                  <td className="hidden px-3 py-3 lg:table-cell">{r.householdSize || "—"}</td>
                  <td className="hidden px-3 py-3 lg:table-cell">{r.phone || "—"}</td>
                  <td className="hidden px-3 py-3 xl:table-cell">{english(r.housing) || "—"}</td>
                  <td className="hidden px-3 py-3 xl:table-cell">{english(r.firstPackage) || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selected && (
        <RequestPanel
          detail={selected.detail}
          error={selected.error}
          onClose={closeRequest}
          statuses={statuses}
          assignees={assignees}
          saving={savingIds.has(selected.id)}
          saveFailed={saveError?.id === selected.id}
          onChange={(change) => updateRequest(selected.id, change)}
          onEditList={setEditingList}
          onPrint={(request) => printRequests([request])}
          onArchive={(archived) => setArchived([selected.id], archived)}
          onNoteCountChange={(noteCount) => {
            const id = selected.id;
            setRequests((list) => list?.map((r) => (r.id === id ? { ...r, noteCount } : r)) ?? list);
          }}
        />
      )}

      {printJob && (
        <PrintRequests
          requests={printJob}
          statuses={statuses}
          assignees={assignees}
          onDone={donePrinting}
        />
      )}

      {editingList === "statuses" && statuses && (
        <OptionListEditor
          title="Status list"
          description="The options for a request's status. Renaming a status keeps the requests on it."
          options={statuses}
          usageCounts={statusCounts}
          withDefault
          removalEffect="will put those requests back on the default status"
          onSave={saveStatuses}
          onClose={() => setEditingList(null)}
        />
      )}

      {editingList === "assignees" && assignees && (
        <OptionListEditor
          title="Delivery list"
          description="The options for “Delivery assigned to”. Renaming someone keeps their assignments."
          options={assignees}
          usageCounts={assignedCounts}
          removalEffect="will leave those requests unassigned"
          onSave={saveAssignees}
          onClose={() => setEditingList(null)}
        />
      )}

      {selectedRequests.length > 0 && (
        <SelectionBar
          selected={selectedRequests}
          onPrint={printRequests}
          archived={view === "archived"}
          onArchive={(ids) => setArchived(ids, view !== "archived")}
          onClear={() => setSelectedIds(new Set())}
        />
      )}
    </section>
  );
}

/** A row checkbox; clicks and keys don't reach the row, which opens the request. */
function Checkbox({
  label,
  checked,
  indeterminate = false,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  onChange: () => void;
}) {
  return (
    <input
      type="checkbox"
      aria-label={label}
      checked={checked}
      disabled={disabled}
      ref={(el) => {
        if (el) el.indeterminate = indeterminate;
      }}
      onChange={onChange}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      className="h-4 w-4 cursor-pointer accent-[var(--primary)] disabled:cursor-default"
    />
  );
}

function sortDirectionLabel({ key, dir }: Sort) {
  if (key === "submitted") return dir === "desc" ? "newest first" : "oldest first";
  if (key === "household") return dir === "asc" ? "smallest first" : "largest first";
  if (key === "status" || key === "assignee") return dir === "asc" ? "list order" : "reverse list order";
  return dir === "asc" ? "A–Z" : "Z–A";
}

/**
 * A request's address in the table, linking to Google Maps in a new tab. The
 * row opens the details panel on click and Enter, so the link keeps both to
 * itself. Addresses too vague to map stay plain text.
 */
function AddressLink({ address, className = "" }: { address: string; className?: string }) {
  if (!isMappableAddress(address)) {
    return (
      <span className={`break-words text-muted ${className}`} title={address}>
        {address}
      </span>
    );
  }
  return (
    <a
      href={mapsSearchUrl(address)}
      target="_blank"
      rel="noopener noreferrer"
      title={`${address} — open in Google Maps`}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      className={`break-words text-muted underline decoration-foreground/25 underline-offset-2 hover:text-primary hover:decoration-primary focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-primary ${className}`}
    >
      {address}
      <span className="sr-only"> (opens Google Maps in a new tab)</span>
    </a>
  );
}

function SortHeader({
  sortKey,
  sort,
  onSort,
  className,
}: {
  sortKey: SortKey;
  sort: Sort;
  onSort: (key: SortKey) => void;
  className?: string;
}) {
  const active = sort.key === sortKey;
  return (
    <th
      aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
      className={`px-3 py-2 font-medium ${className ?? ""}`}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        title={`Sort by ${SORT_LABELS[sortKey].toLowerCase()}`}
        className={`-mx-1.5 flex cursor-pointer items-center gap-1 rounded px-1.5 py-1 uppercase tracking-wide outline-none hover:bg-foreground/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary ${active ? "text-foreground" : ""}`}
      >
        {SORT_LABELS[sortKey]}
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          fill="currentColor"
          className={`h-3.5 w-3.5 transition-transform ${active ? "" : "opacity-0"} ${active && sort.dir === "desc" ? "rotate-180" : ""}`}
        >
          <path fillRule="evenodd" d="M10 17a.75.75 0 0 1-.75-.75V5.6L5.3 9.7a.75.75 0 1 1-1.1-1.02l5.25-5.5a.75.75 0 0 1 1.1 0l5.25 5.5a.75.75 0 1 1-1.1 1.02l-3.95-4.1v10.65A.75.75 0 0 1 10 17Z" clipRule="evenodd" />
        </svg>
      </button>
    </th>
  );
}

function SaveErrorMessage({ name, className }: { name: string; className?: string }) {
  return (
    <p role="alert" className={`text-sm text-red-700 ${className ?? ""}`}>
      Couldn&apos;t save the change{name ? ` for ${name}` : ""}, so it hasn&apos;t changed. Please try again.
    </p>
  );
}

function RequestPanel({
  detail,
  error,
  onClose,
  statuses,
  assignees,
  saving,
  saveFailed,
  onChange,
  onEditList,
  onPrint,
  onArchive,
  onNoteCountChange,
}: {
  detail: CareRequestDetail | null;
  error: boolean;
  onClose: () => void;
  statuses: RequestStatusOption[] | null;
  assignees: Assignee[] | null;
  saving: boolean;
  saveFailed: boolean;
  onChange: (change: RequestChange) => void;
  onEditList: (list: "statuses" | "assignees") => void;
  onPrint: (request: CareRequestDetail) => void;
  /** Archives the request, or unarchives it if `archived` is false. */
  onArchive: (archived: boolean) => void;
  onNoteCountChange: (count: number) => void;
}) {
  // Bumped when notes change, so an open History section reloads.
  const [noteChanges, setNoteChanges] = useState(0);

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
            <h3 id="request-title" className="text-lg font-semibold text-black">
              {detail?.name || (error ? "Request" : "Loading…")}
            </h3>
            {detail && (
              <p className="text-sm text-muted">
                Submitted {formatDate(detail.submittedAt, true)} · Sheet row {detail.row}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => detail && onPrint(detail)}
              disabled={!detail}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-sm text-muted hover:bg-primary/5 hover:text-primary disabled:cursor-default disabled:opacity-40"
            >
              <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
                <path fillRule="evenodd" d="M5 2.75C5 1.78 5.78 1 6.75 1h6.5c.97 0 1.75.78 1.75 1.75v3.55l.3.04c1.54.2 2.7 1.51 2.7 3.06v4.85c0 .97-.78 1.75-1.75 1.75H15v1.25c0 .97-.78 1.75-1.75 1.75h-6.5C5.78 19 5 18.22 5 17.25V16H3.75C2.78 16 2 15.22 2 14.25V9.4c0-1.55 1.16-2.86 2.7-3.06l.3-.04V2.75ZM13.5 6.13V2.75a.25.25 0 0 0-.25-.25h-6.5a.25.25 0 0 0-.25.25v3.38a41.3 41.3 0 0 1 7 0Zm-7 6.12v5c0 .14.11.25.25.25h6.5c.14 0 .25-.11.25-.25v-5a.25.25 0 0 0-.25-.25h-6.5a.25.25 0 0 0-.25.25Z" clipRule="evenodd" />
              </svg>
              Print
            </button>
            <button
              type="button"
              onClick={() => detail && onArchive(detail.archivedAt === null)}
              disabled={!detail}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-sm text-muted hover:bg-primary/5 hover:text-primary disabled:cursor-default disabled:opacity-40"
            >
              {ARCHIVE_ICON}
              {detail?.archivedAt ? "Unarchive" : "Archive"}
            </button>
            <button
              type="button"
              onClick={onClose}
              autoFocus
              className="cursor-pointer rounded-lg px-2 py-1 text-sm text-muted hover:bg-primary/5 hover:text-primary"
            >
              Close
            </button>
          </div>
        </header>

        {detail?.archivedAt && (
          <p role="status" className="flex items-center gap-2 border-b border-foreground/10 bg-foreground/5 px-6 py-2.5 text-sm">
            {ARCHIVE_ICON}
            <span>
              Archived {formatDate(detail.archivedAt, true)}
              {detail.archivedBy && <> by {detail.archivedBy}</>}. It&apos;s hidden from the main list.
            </span>
          </p>
        )}

        {detail && (
          <div className="grid gap-4 border-b border-foreground/10 px-6 py-4 sm:grid-cols-2">
            <div>
              <p className="mb-1.5 text-xs font-medium text-muted">Status</p>
              <StatusSelect
                value={detail.statusId}
                statuses={statuses}
                saving={saving}
                onChange={(statusId) => onChange({ statusId })}
                onEditList={() => onEditList("statuses")}
                label="Status"
                className="w-full"
              />
              {detail.statusUpdatedAt && (
                <p className="mt-2 text-xs text-muted">
                  Updated {formatDate(detail.statusUpdatedAt, true)} by {detail.statusUpdatedBy}
                </p>
              )}
            </div>
            <div>
              <p className="mb-1.5 text-xs font-medium text-muted">Delivery assigned to</p>
              <AssigneeSelect
                value={detail.assigneeId}
                assignees={assignees}
                saving={saving}
                onChange={(assigneeId) => onChange({ assigneeId })}
                onEditList={() => onEditList("assignees")}
                label="Delivery assigned to"
                className="w-full"
              />
              {detail.assignmentUpdatedAt && (
                <p className="mt-2 text-xs text-muted">
                  Updated {formatDate(detail.assignmentUpdatedAt, true)} by {detail.assignmentUpdatedBy}
                </p>
              )}
            </div>
            <div>
              <p className="mb-1.5 text-xs font-medium text-muted">Printed</p>
              <PrintedSelect
                printed={detail.printedAt !== null}
                saving={saving}
                onChange={(printed) => onChange({ printed })}
                label="Printed"
                className="w-full"
              />
              {detail.printedAt && (
                <p className="mt-2 text-xs text-muted">
                  Printed {formatDate(detail.printedAt, true)}
                  {detail.printedBy && <> by {detail.printedBy}</>}
                </p>
              )}
            </div>
            {saveFailed && <SaveErrorMessage name={detail.name} className="sm:col-span-2" />}
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-6 py-4">
          {error && (
            <p role="alert" className="text-sm text-red-700">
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
            <RequestNotes
              key={`notes-${detail.id}`}
              requestId={detail.id}
              onCountChange={(count) => {
                setNoteChanges((n) => n + 1);
                onNoteCountChange(count);
              }}
              onEdited={() => setNoteChanges((n) => n + 1)}
            />
          )}
          {detail && isMappableAddress(detail.address) && (
            <section aria-labelledby="address-heading" className="mb-2 border-b border-foreground/10 pb-4">
              <h4 id="address-heading" className="text-xs font-medium text-muted">
                Delivery address
              </h4>
              <p className="mt-1 mb-3 whitespace-pre-wrap break-words text-sm">{detail.address}</p>
              <AddressMap address={detail.address} />
            </section>
          )}
          {detail && (
            <dl className="divide-y divide-foreground/10">
              {detail.answers.map((a, i) => (
                <div key={i} className="py-3">
                  <dt className="text-xs font-medium text-muted" title={a.fullQuestion}>
                    {a.question}
                  </dt>
                  <dd className="mt-1 whitespace-pre-wrap break-words text-sm">{a.answer}</dd>
                </div>
              ))}
            </dl>
          )}
          {detail && (
            <RequestHistory
              key={`history-${detail.id}`}
              requestId={detail.id}
              refreshKey={`${detail.statusId}|${detail.assigneeId}|${detail.printedAt}|${detail.archivedAt}|${noteChanges}`}
            />
          )}
        </div>
      </aside>
    </div>
  );
}
