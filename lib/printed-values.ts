// Shared with the browser, so this can't import anything server-only.

export type RequestPrintInfo = {
  /** When the request was last printed or marked as printed; null if never. */
  printedAt: string | null;
  printedBy: string | null;
};

export const NOT_PRINTED: RequestPrintInfo = { printedAt: null, printedBy: null };
