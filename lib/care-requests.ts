import "server-only";
import { getAssignment, getAssignments } from "@/lib/assignees";
import { checklistItems, isChecklistColumn, learnJoins } from "@/lib/checklists";
import { getArchived, getArchivedRequests } from "@/lib/archived";
import { NOT_ARCHIVED, type RequestArchiveInfo } from "@/lib/archived-values";
import { getNoteCount, getNoteCounts } from "@/lib/notes";
import { getPrinted, getPrintedRequests } from "@/lib/printed";
import { NOT_PRINTED, type RequestPrintInfo } from "@/lib/printed-values";
import { UNASSIGNED, type RequestAssignmentInfo } from "@/lib/assignee-values";
import { getRequestStatus, getRequestStatuses, listStatuses } from "@/lib/request-status";
import { defaultStatusInfo, type RequestStatusInfo } from "@/lib/request-status-values";
import { getSheetValues, requireEnv } from "@/lib/sheets";

// Responses from the Care Package Intake Form. The first row holds the form
// questions; each later row is one request. A request's id is its form
// timestamp, so it survives rows being sorted or deleted.
const CACHE_TTL_MS = 60_000;

export type CareRequestSummary = RequestStatusInfo & RequestAssignmentInfo & RequestPrintInfo & RequestArchiveInfo & {
  id: string;
  row: number;
  submittedAt: string | null;
  name: string;
  phone: string;
  language: string;
  delivery: string;
  householdSize: string;
  housing: string;
  firstPackage: string;
  /** The delivery address as typed in the form (free text, may be empty). */
  address: string;
  /** How many notes people have left on it. */
  noteCount: number;
};

export type CareRequestDetail = CareRequestSummary & {
  answers: {
    question: string;
    fullQuestion: string;
    answer: string;
    /** The ticked items, when the question was a checkbox question. */
    items?: string[];
  }[];
};

// Summary fields are found by the start of their (English) question, so they
// survive the form's columns being reordered.
const SUMMARY_COLUMNS = {
  submittedAt: "Timestamp",
  name: "Primary Contact First Name",
  phone: "Phone Number",
  language: "Preferred Language",
  delivery: "How would you like to receive",
  householdSize: "Total household size",
  housing: "What is your current housing situation",
  firstPackage: "Is this your first care package",
  address: "If you need the package delivered what is your FULL address",
} as const;

type Sheet = {
  questions: string[];
  fullQuestions: string[];
  rows: string[][];
  ids: string[];
  /** Per column: the learned joins if it's a checkbox question, else null. */
  checklists: (ReadonlySet<string> | null)[];
};

let cache: { sheet: Sheet; fetchedAt: number } | null = null;

/**
 * Form questions are bilingual and often long, e.g.
 * "Preferred Language / Idioma preferido:". Keep the first English line.
 */
function shortQuestion(header: string): string {
  const firstLine = header.trim().split("\n")[0];
  const english = firstLine.split(/\s+(?:\/{1,2}|-{2,})\s*/)[0];
  return english.replace(/[\s:]+$/, "") || firstLine;
}

/** "10/22/2026 7:51:50" (sheet local time) -> "2026-10-22T07:51:50" */
function parseTimestamp(value: string | undefined): string | null {
  const m = value?.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}) (\d{1,2}):(\d{2}):(\d{2})$/);
  if (!m) return null;
  const [, month, day, year, hour, minute, second] = m;
  const pad = (n: string) => n.padStart(2, "0");
  return `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${minute}:${second}`;
}

/**
 * Timestamps only have one-second precision, so a repeat gets a "~2" suffix to
 * keep every request reachable. Rows without a usable timestamp fall back to
 * their row number, which isn't stable if the sheet is reordered.
 */
function requestIds(questions: string[], rows: string[][]): string[] {
  const column = questions.findIndex((q) => q.startsWith(SUMMARY_COLUMNS.submittedAt));
  const seen = new Map<string, number>();
  return rows.map((cells, i) => {
    const base = parseTimestamp(cells[column]) ?? `row-${i + 2}`;
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return count === 1 ? base : `${base}~${count}`;
  });
}

async function getSheet(): Promise<Sheet> {
  if (cache && Date.now() - cache.fetchedAt < CACHE_TTL_MS) return cache.sheet;

  const [header = [], ...rows] = await getSheetValues(
    requireEnv("REQUESTS_SHEET_ID"),
    process.env.REQUESTS_SHEET_RANGE ?? "'All responses'",
  );
  const questions = header.map(shortQuestion);
  const sheet = {
    questions,
    fullQuestions: header.map((h) => h.trim()),
    rows,
    ids: requestIds(questions, rows),
    // Checkbox questions are recognised from all the responses together.
    checklists: header.map((_, i) => {
      const column = rows.map((cells) => cells[i] ?? "");
      return isChecklistColumn(column) ? new Set(learnJoins(column)) : null;
    }),
  };
  cache = { sheet, fetchedAt: Date.now() };
  return sheet;
}

function summarize(
  sheet: Sheet,
  cells: string[],
  row: number,
  statusInfo: RequestStatusInfo,
  assignmentInfo: RequestAssignmentInfo,
  printInfo: RequestPrintInfo & RequestArchiveInfo,
  noteCount: number,
): CareRequestSummary {
  const get = (prefix: string) => {
    const i = sheet.questions.findIndex((q) => q.startsWith(prefix));
    return i === -1 ? "" : (cells[i] ?? "").trim();
  };
  return {
    ...statusInfo,
    ...assignmentInfo,
    ...printInfo,
    id: sheet.ids[row - 2],
    row,
    submittedAt: parseTimestamp(get(SUMMARY_COLUMNS.submittedAt)),
    name: get(SUMMARY_COLUMNS.name),
    phone: get(SUMMARY_COLUMNS.phone),
    language: get(SUMMARY_COLUMNS.language),
    delivery: get(SUMMARY_COLUMNS.delivery),
    householdSize: get(SUMMARY_COLUMNS.householdSize),
    housing: get(SUMMARY_COLUMNS.housing),
    firstPackage: get(SUMMARY_COLUMNS.firstPackage),
    address: get(SUMMARY_COLUMNS.address),
    noteCount,
  };
}

const isBlank = (cells: string[]) => cells.every((c) => !c?.trim());

/** All requests, newest first. */
export async function listCareRequests(): Promise<CareRequestSummary[]> {
  const [sheet, statusList, statuses, assignments, printed, noteCounts, archived] = await Promise.all([
    getSheet(),
    listStatuses(),
    getRequestStatuses(),
    getAssignments(),
    getPrintedRequests(),
    getNoteCounts(),
    getArchivedRequests(),
  ]);
  const defaultStatus = defaultStatusInfo(statusList);
  return sheet.rows
    .map((cells, i) => ({ cells, row: i + 2, id: sheet.ids[i] }))
    .filter(({ cells }) => !isBlank(cells))
    .map(({ cells, row, id }) =>
      summarize(
        sheet,
        cells,
        row,
        statuses.get(id) ?? defaultStatus,
        assignments.get(id) ?? UNASSIGNED,
        { ...(printed.get(id) ?? NOT_PRINTED), ...(archived.get(id) ?? NOT_ARCHIVED) },
        noteCounts.get(id) ?? 0,
      ),
    )
    .sort((a, b) => (b.submittedAt ?? "").localeCompare(a.submittedAt ?? ""));
}

function detail(
  sheet: Sheet,
  index: number,
  statusInfo: RequestStatusInfo,
  assignmentInfo: RequestAssignmentInfo,
  printInfo: RequestPrintInfo & RequestArchiveInfo,
  noteCount: number,
): CareRequestDetail | null {
  const cells = sheet.rows[index];
  if (!cells || isBlank(cells)) return null;

  const answers = cells.flatMap((value, i) => {
    const answer = value?.trim();
    if (!answer) return [];
    const checklist = sheet.checklists[i];
    return [{
      question: sheet.questions[i] || `Column ${i + 1}`,
      fullQuestion: sheet.fullQuestions[i] ?? "",
      answer,
      ...(checklist && { items: checklistItems(answer, checklist) }),
    }];
  });
  return { ...summarize(sheet, cells, index + 2, statusInfo, assignmentInfo, printInfo, noteCount), answers };
}

/** One request with every answered question, or null if there's no such request. */
export async function getCareRequest(id: string): Promise<CareRequestDetail | null> {
  const [sheet, statusList, savedStatus, assignmentInfo, printInfo, noteCount, archiveInfo] = await Promise.all([
    getSheet(),
    listStatuses(),
    getRequestStatus(id),
    getAssignment(id),
    getPrinted(id),
    getNoteCount(id),
    getArchived(id),
  ]);
  const statusInfo = savedStatus ?? defaultStatusInfo(statusList);
  return detail(sheet, sheet.ids.indexOf(id), statusInfo, assignmentInfo, { ...printInfo, ...archiveInfo }, noteCount);
}

/** Several requests with every answered question, in the order asked; unknown ids are skipped. */
export async function getCareRequests(ids: string[]): Promise<CareRequestDetail[]> {
  const [sheet, statusList, statuses, assignments, printed, noteCounts, archived] = await Promise.all([
    getSheet(),
    listStatuses(),
    getRequestStatuses(),
    getAssignments(),
    getPrintedRequests(),
    getNoteCounts(),
    getArchivedRequests(),
  ]);
  const defaultStatus = defaultStatusInfo(statusList);
  return ids.flatMap((id) => {
    const found = detail(
      sheet,
      sheet.ids.indexOf(id),
      statuses.get(id) ?? defaultStatus,
      assignments.get(id) ?? UNASSIGNED,
      { ...(printed.get(id) ?? NOT_PRINTED), ...(archived.get(id) ?? NOT_ARCHIVED) },
      noteCounts.get(id) ?? 0,
    );
    return found ? [found] : [];
  });
}

/** The ids that belong to requests in the sheet, in the order given. */
export async function existingRequestIds(ids: string[]): Promise<string[]> {
  const sheet = await getSheet();
  const known = new Set(sheet.ids.filter((_, i) => !isBlank(sheet.rows[i])));
  return ids.filter((id) => known.has(id));
}

/**
 * The names of the requests that exist, by id (for the audit trail); unknown
 * ids are left out. Reads only the cached sheet.
 */
export async function getRequestNames(ids: string[]): Promise<Map<string, string>> {
  const sheet = await getSheet();
  const nameColumn = sheet.questions.findIndex((q) => q.startsWith(SUMMARY_COLUMNS.name));
  const names = new Map<string, string>();
  for (const id of ids) {
    const i = sheet.ids.indexOf(id);
    if (i === -1 || isBlank(sheet.rows[i])) continue;
    names.set(id, nameColumn === -1 ? "" : (sheet.rows[i][nameColumn] ?? "").trim());
  }
  return names;
}
