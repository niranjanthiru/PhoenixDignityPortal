import "server-only";
import { getSheetValues, requireEnv } from "@/lib/sheets";

// Responses from the Care Package Intake Form. The first row holds the form
// questions; each later row is one request. A request's id is its sheet row
// number, which stays stable because the form only appends rows.
const CACHE_TTL_MS = 60_000;

export type CareRequestSummary = {
  row: number;
  submittedAt: string | null;
  name: string;
  phone: string;
  language: string;
  delivery: string;
  householdSize: string;
  housing: string;
  firstPackage: string;
};

export type CareRequestDetail = CareRequestSummary & {
  answers: { question: string; fullQuestion: string; answer: string }[];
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
} as const;

type Sheet = { questions: string[]; fullQuestions: string[]; rows: string[][] };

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

async function getSheet(): Promise<Sheet> {
  if (cache && Date.now() - cache.fetchedAt < CACHE_TTL_MS) return cache.sheet;

  const [header = [], ...rows] = await getSheetValues(
    requireEnv("REQUESTS_SHEET_ID"),
    process.env.REQUESTS_SHEET_RANGE ?? "'All responses'",
  );
  const sheet = {
    questions: header.map(shortQuestion),
    fullQuestions: header.map((h) => h.trim()),
    rows,
  };
  cache = { sheet, fetchedAt: Date.now() };
  return sheet;
}

function summarize(sheet: Sheet, cells: string[], row: number): CareRequestSummary {
  const get = (prefix: string) => {
    const i = sheet.questions.findIndex((q) => q.startsWith(prefix));
    return i === -1 ? "" : (cells[i] ?? "").trim();
  };
  return {
    row,
    submittedAt: parseTimestamp(get(SUMMARY_COLUMNS.submittedAt)),
    name: get(SUMMARY_COLUMNS.name),
    phone: get(SUMMARY_COLUMNS.phone),
    language: get(SUMMARY_COLUMNS.language),
    delivery: get(SUMMARY_COLUMNS.delivery),
    householdSize: get(SUMMARY_COLUMNS.householdSize),
    housing: get(SUMMARY_COLUMNS.housing),
    firstPackage: get(SUMMARY_COLUMNS.firstPackage),
  };
}

const isBlank = (cells: string[]) => cells.every((c) => !c?.trim());

/** All requests, newest first. */
export async function listCareRequests(): Promise<CareRequestSummary[]> {
  const sheet = await getSheet();
  return sheet.rows
    .map((cells, i) => ({ cells, row: i + 2 }))
    .filter(({ cells }) => !isBlank(cells))
    .map(({ cells, row }) => summarize(sheet, cells, row))
    .sort((a, b) => (b.submittedAt ?? "").localeCompare(a.submittedAt ?? ""));
}

/** One request with every answered question, or null if the row is empty. */
export async function getCareRequest(row: number): Promise<CareRequestDetail | null> {
  const sheet = await getSheet();
  const cells = sheet.rows[row - 2];
  if (!cells || isBlank(cells)) return null;

  const answers = cells.flatMap((value, i) => {
    const answer = value?.trim();
    if (!answer) return [];
    return [{
      question: sheet.questions[i] || `Column ${i + 1}`,
      fullQuestion: sheet.fullQuestions[i] ?? "",
      answer,
    }];
  });
  return { ...summarize(sheet, cells, row), answers };
}
