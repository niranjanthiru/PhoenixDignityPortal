// Date ranges for filtering requests by the day they were submitted. Shared with
// the browser, so this can't import anything server-only.
//
// Days are "YYYY-MM-DD" strings. Request timestamps are the sheet's local time
// ("2026-10-22T07:51:50"), so a request's day is just the first 10 characters
// and ranges compare as strings, with no time zone conversion.

/** Inclusive on both ends; null means open-ended. */
export type DateRange = { from: string | null; to: string | null };

export const ALL_DATES: DateRange = { from: null, to: null };

const pad = (n: number) => String(n).padStart(2, "0");

/** The browser's local day. */
export const toDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const monthRange = (year: number, month: number): DateRange => ({
  from: toDay(new Date(year, month, 1)),
  to: toDay(new Date(year, month + 1, 0)),
});

export type DatePreset = { key: string; label: string; range: DateRange };

/** Quick picks, relative to `now`. */
export function datePresets(now = new Date()): DatePreset[] {
  const y = now.getFullYear();
  const m = now.getMonth();
  const today = toDay(now);
  const daysAgo = (n: number) => toDay(new Date(y, m, now.getDate() - n));
  return [
    { key: "this-month", label: "This month", range: monthRange(y, m) },
    { key: "last-month", label: "Last month", range: monthRange(y, m - 1) },
    { key: "last-30", label: "Last 30 days", range: { from: daysAgo(29), to: today } },
    { key: "last-90", label: "Last 90 days", range: { from: daysAgo(89), to: today } },
    { key: "this-year", label: "This year", range: { from: `${y}-01-01`, to: `${y}-12-31` } },
    { key: "all", label: "All dates", range: ALL_DATES },
  ];
}

/** What the request list starts with: this month. */
export const defaultDateRange = (now = new Date()): DateRange => monthRange(now.getFullYear(), now.getMonth());

export const isAllDates = (r: DateRange) => r.from === null && r.to === null;

export const sameRange = (a: DateRange, b: DateRange) => a.from === b.from && a.to === b.to;

/** Whether a request submitted at `submittedAt` falls in the range. Undated requests only match "All dates". */
export function inDateRange(submittedAt: string | null, range: DateRange) {
  if (isAllDates(range)) return true;
  const day = submittedAt?.slice(0, 10);
  if (!day) return false;
  return (range.from === null || day >= range.from) && (range.to === null || day <= range.to);
}

const dayFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });
const dayNoYearFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

// Parsed as a local date, so the label shows the same day as the string.
const parseDay = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
};

/** "Oct 1 – 22, 2026"-style label for a custom range. */
export function formatRange({ from, to }: DateRange) {
  if (from && to) {
    if (from === to) return dayFormat.format(parseDay(from));
    const sameYear = from.slice(0, 4) === to.slice(0, 4);
    return `${(sameYear ? dayNoYearFormat : dayFormat).format(parseDay(from))} – ${dayFormat.format(parseDay(to))}`;
  }
  if (from) return `Since ${dayFormat.format(parseDay(from))}`;
  if (to) return `Until ${dayFormat.format(parseDay(to))}`;
  return "All dates";
}

/** The preset's name when the range is one, otherwise the dates. */
export function rangeLabel(range: DateRange, now = new Date()) {
  return datePresets(now).find((p) => sameRange(p.range, range))?.label ?? formatRange(range);
}

/** For mid-sentence use: "this month", "in the last 30 days", "between Oct 1 and Oct 22, 2026". */
export function rangePhrase(range: DateRange, now = new Date()) {
  const preset = datePresets(now).find((p) => sameRange(p.range, range));
  if (preset) return PRESET_PHRASES[preset.key];
  const { from, to } = range;
  if (from && to && from !== to) return `between ${formatRange(range).replace(" – ", " and ")}`;
  if (from && to) return `on ${formatRange(range)}`;
  return formatRange(range).replace(/^(Since|Until)/, (w) => w.toLowerCase());
}

const PRESET_PHRASES: Record<string, string> = {
  "this-month": "this month",
  "last-month": "last month",
  "last-30": "in the last 30 days",
  "last-90": "in the last 90 days",
  "this-year": "this year",
  all: "",
};
