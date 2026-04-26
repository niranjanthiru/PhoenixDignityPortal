// Filtering, searching and sorting the request list in the browser. Shared with
// the browser, so this can't import anything server-only.
import type { Assignee } from "@/lib/assignee-values";
import type { CareRequestSummary } from "@/lib/care-requests";
import { ALL_DATES, inDateRange, isAllDates, type DateRange } from "@/lib/date-range";
import type { RequestStatusOption } from "@/lib/request-status-values";

/** "Delivery / Entrega, Pickup / Recolección" -> "Delivery, Pickup" */
export function english(value: string) {
  return value
    .split(", ")
    .map((part) => part.split(" / ")[0])
    .join(", ");
}

/** A request's ways to receive the package, e.g. ["Delivery", "Pickup"]. */
export function receiveMethods(r: CareRequestSummary): string[] {
  return english(r.delivery)
    .split(", ")
    .map((m) => m.trim())
    .filter(Boolean);
}

/** Selected values per filter; an empty list means "any". */
export type Filters = {
  /** Status ids. */
  status: string[];
  /** Assignee ids, or "" for unassigned. */
  assignee: string[];
  receiveBy: string[];
  /** "Yes", "No", or "" for not answered. */
  firstPackage: string[];
  /** "yes" or "no". */
  printed: string[];
  /** Day submitted. */
  dates: DateRange;
};

export const NO_FILTERS: Filters = {
  status: [],
  assignee: [],
  receiveBy: [],
  firstPackage: [],
  printed: [],
  dates: ALL_DATES,
};

export const activeFilterCount = (f: Filters) =>
  f.status.length + f.assignee.length + f.receiveBy.length + f.firstPackage.length + f.printed.length +
  (isAllDates(f.dates) ? 0 : 1);

export const printedValue = (r: CareRequestSummary) => (r.printedAt === null ? "no" : "yes");

export type SortKey = "submitted" | "name" | "status" | "assignee" | "receiveBy" | "household";
export type Sort = { key: SortKey; dir: "asc" | "desc" };

export const DEFAULT_SORT: Sort = { key: "submitted", dir: "desc" };

export const SORT_LABELS: Record<SortKey, string> = {
  submitted: "Submitted",
  name: "Name",
  status: "Status",
  assignee: "Delivery",
  receiveBy: "Receive by",
  household: "Household",
};

/** Newest first for dates, A–Z (or list order) for everything else. */
export const firstSortDir = (key: SortKey): Sort["dir"] => (key === "submitted" ? "desc" : "asc");

export const firstPackageValue = (r: CareRequestSummary) => english(r.firstPackage);

function matches(r: CareRequestSummary, f: Filters, q: string) {
  if (f.status.length && !f.status.includes(String(r.statusId))) return false;
  if (f.assignee.length && !f.assignee.includes(r.assigneeId === null ? "" : String(r.assigneeId))) {
    return false;
  }
  if (f.receiveBy.length && !receiveMethods(r).some((m) => f.receiveBy.includes(m))) return false;
  if (f.firstPackage.length && !f.firstPackage.includes(firstPackageValue(r))) return false;
  if (f.printed.length && !f.printed.includes(printedValue(r))) return false;
  if (!inDateRange(r.submittedAt, f.dates)) return false;
  return (
    !q ||
    [r.name, r.phone, r.language, r.delivery, r.housing, r.address].some((field) =>
      field.toLowerCase().includes(q),
    )
  );
}

/**
 * Applies the search, filters and sort. Blank values (no name, unassigned, an
 * unreadable household size) always sort last; ties fall back to newest first.
 */
export function viewRequests(
  requests: CareRequestSummary[],
  {
    query,
    filters,
    sort,
    statuses,
    assignees,
  }: {
    query: string;
    filters: Filters;
    sort: Sort;
    statuses: RequestStatusOption[] | null;
    assignees: Assignee[] | null;
  },
): CareRequestSummary[] {
  const q = query.trim().toLowerCase();
  const statusOrder = new Map(statuses?.map((s, i) => [s.id, i]));
  const assigneeOrder = new Map(assignees?.map((a, i) => [a.id, i]));

  const sortValue = (r: CareRequestSummary): string | number | null => {
    switch (sort.key) {
      case "submitted":
        return r.submittedAt;
      case "name":
        return r.name.toLowerCase() || null;
      case "status":
        return r.statusId === null ? null : (statusOrder.get(r.statusId) ?? null);
      case "assignee":
        return r.assigneeId === null ? null : (assigneeOrder.get(r.assigneeId) ?? null);
      case "receiveBy":
        return english(r.delivery).toLowerCase() || null;
      case "household": {
        const n = parseInt(r.householdSize, 10);
        return Number.isNaN(n) ? null : n;
      }
    }
  };

  const direction = sort.dir === "asc" ? 1 : -1;
  return requests
    .filter((r) => matches(r, filters, q))
    .map((r) => ({ r, v: sortValue(r) }))
    .sort((a, b) => {
      if (a.v !== b.v) {
        if (a.v === null) return 1;
        if (b.v === null) return -1;
        return (a.v < b.v ? -1 : 1) * direction;
      }
      return (b.r.submittedAt ?? "").localeCompare(a.r.submittedAt ?? "");
    })
    .map(({ r }) => r);
}
