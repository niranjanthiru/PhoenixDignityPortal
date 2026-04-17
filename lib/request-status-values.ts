// Shared with the browser, so this can't import anything server-only.
import type { ListOption } from "@/lib/chip-colors";

/** A status in the editable list. The default one is shown for requests nobody has set. */
export type RequestStatusOption = ListOption & { isDefault: boolean };

export type RequestStatusInfo = {
  /** null only if the status list is empty. */
  statusId: number | null;
  /** null while the request is on the default status. */
  statusUpdatedAt: string | null;
  statusUpdatedBy: string | null;
};

/** What a request has until someone sets its status. */
export function defaultStatusInfo(statuses: RequestStatusOption[]): RequestStatusInfo {
  return {
    statusId: statuses.find((s) => s.isDefault)?.id ?? null,
    statusUpdatedAt: null,
    statusUpdatedBy: null,
  };
}
