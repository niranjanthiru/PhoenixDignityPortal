import "server-only";
import { getSql } from "@/lib/db";
import { NOT_PRINTED, type RequestPrintInfo } from "@/lib/printed-values";

// Whether each request has been printed. Reads aren't cached, so changes are
// visible to everyone straight away.

function toInfo(row: Record<string, unknown>): RequestPrintInfo {
  return {
    printedAt: (row.printed_at as Date).toISOString(),
    printedBy: row.printed_by as string,
  };
}

/** Every printed request, by request id. */
export async function getPrintedRequests(): Promise<Map<string, RequestPrintInfo>> {
  const rows = await getSql()`SELECT request_id, printed_at, printed_by FROM care_request_printed`;
  return new Map(rows.map((row) => [row.request_id as string, toInfo(row)]));
}

export async function getPrinted(requestId: string): Promise<RequestPrintInfo> {
  const [row] = await getSql()`
    SELECT printed_at, printed_by FROM care_request_printed WHERE request_id = ${requestId}
  `;
  return row ? toInfo(row) : NOT_PRINTED;
}

/** Marks one request as printed (now) or not printed. */
export async function setPrinted(
  requestId: string,
  printed: boolean,
  by: string,
): Promise<RequestPrintInfo> {
  if (!printed) {
    await getSql()`DELETE FROM care_request_printed WHERE request_id = ${requestId}`;
    return NOT_PRINTED;
  }
  const [result] = await markPrinted([requestId], by);
  return result.info;
}

/** Marks requests as printed now, e.g. when they're printed from the app. */
export async function markPrinted(
  requestIds: string[],
  by: string,
): Promise<{ id: string; info: RequestPrintInfo }[]> {
  const rows = await getSql()`
    INSERT INTO care_request_printed (request_id, printed_by)
    SELECT id, ${by} FROM unnest(${requestIds}::text[]) AS id
    ON CONFLICT (request_id) DO UPDATE
      SET printed_at = now(), printed_by = EXCLUDED.printed_by
    RETURNING request_id, printed_at, printed_by
  `;
  return rows.map((row) => ({ id: row.request_id as string, info: toInfo(row) }));
}
