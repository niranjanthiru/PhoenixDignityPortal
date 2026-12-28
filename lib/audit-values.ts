// The audit trail's entry types and how they read. Shared with the browser, so
// this can't import anything server-only.

type ListChanges = {
  added: string[];
  removed: string[];
  renamed: { from: string; to: string }[];
  recolored: string[];
  reordered: boolean;
  /** Status list only: the default moved from one status to another. */
  defaultChanged?: { from: string | null; to: string } | null;
};

/** What each action stores in `details`. Names are as they were at the time. */
export type AuditDetails = {
  sign_in: { role: string };
  sign_in_denied: { reason: "not_on_list" | "unverified" | "sheet_error" };
  sign_out: Record<string, never>;
  status_changed: { requestName: string; from: string | null; to: string };
  assignment_changed: { requestName: string; from: string | null; to: string | null };
  printed: { requestName: string; via: "print" | "manual" };
  unprinted: { requestName: string };
  archived: { requestName: string };
  unarchived: { requestName: string };
  note_added: { requestName: string; noteId: number; body: string };
  note_edited: { requestName: string; noteId: number; from: string; to: string };
  note_deleted: { requestName: string; noteId: number; body: string; author: string };
  status_list_changed: ListChanges;
  delivery_list_changed: ListChanges;
};

export type AuditAction = keyof AuditDetails;

export type AuditEntry = {
  [A in AuditAction]: {
    id: number;
    at: string;
    actor: string;
    action: A;
    requestId: string | null;
    details: AuditDetails[A];
  };
}[AuditAction];

/** Groups for the action filter, in display order. */
export const ACTION_GROUPS: { key: string; label: string; actions: AuditAction[] }[] = [
  { key: "sign-ins", label: "Sign-ins", actions: ["sign_in", "sign_in_denied", "sign_out"] },
  { key: "status", label: "Status changes", actions: ["status_changed"] },
  { key: "delivery", label: "Delivery assignments", actions: ["assignment_changed"] },
  { key: "printing", label: "Printing", actions: ["printed", "unprinted"] },
  { key: "archive", label: "Archiving", actions: ["archived", "unarchived"] },
  { key: "notes", label: "Notes", actions: ["note_added", "note_edited", "note_deleted"] },
  { key: "lists", label: "List edits", actions: ["status_list_changed", "delivery_list_changed"] },
];

export const AUDIT_ACTIONS = ACTION_GROUPS.flatMap((g) => g.actions);

export const isAuditAction = (value: unknown): value is AuditAction =>
  typeof value === "string" && (AUDIT_ACTIONS as string[]).includes(value);

const DENIED_REASONS: Record<AuditDetails["sign_in_denied"]["reason"], string> = {
  not_on_list: "not on the access list",
  unverified: "Google email not verified",
  sheet_error: "the access list couldn't be read",
};

const quote = (name: string | null, empty: string) => (name ? `“${name}”` : empty);

function listSummary(c: ListChanges): string {
  const parts = [
    c.added.length && `added ${c.added.map((n) => quote(n, "")).join(", ")}`,
    c.removed.length && `removed ${c.removed.map((n) => quote(n, "")).join(", ")}`,
    c.renamed.length && `renamed ${c.renamed.map((r) => `${quote(r.from, "")} to ${quote(r.to, "")}`).join(", ")}`,
    c.recolored.length && `recoloured ${c.recolored.map((n) => quote(n, "")).join(", ")}`,
    c.defaultChanged && `made ${quote(c.defaultChanged.to, "")} the default`,
    c.reordered && "reordered it",
  ].filter(Boolean);
  return parts.length ? parts.join("; ") : "saved it without changes";
}

/**
 * One line describing the entry, without the actor, e.g. "changed the status
 * from “NEED TO TEXT YET” to “TEXTED”". `withRequest` names the request too,
 * for lists that mix requests.
 */
export function describeEntry(entry: AuditEntry, { withRequest = true } = {}): string {
  const on = (name: string) => (withRequest ? ` for ${name || "a request with no name"}` : "");
  switch (entry.action) {
    case "sign_in":
      return `signed in (${entry.details.role})`;
    case "sign_in_denied":
      return `was refused sign-in: ${DENIED_REASONS[entry.details.reason] ?? entry.details.reason}`;
    case "sign_out":
      return "signed out";
    case "status_changed": {
      const d = entry.details;
      return `changed the status${on(d.requestName)} from ${quote(d.from, "the default")} to ${quote(d.to, "")}`;
    }
    case "assignment_changed": {
      const d = entry.details;
      if (d.to === null) return `unassigned the delivery${on(d.requestName)} (was ${quote(d.from, "nobody")})`;
      return d.from === null
        ? `assigned the delivery${on(d.requestName)} to ${quote(d.to, "")}`
        : `reassigned the delivery${on(d.requestName)} from ${quote(d.from, "")} to ${quote(d.to, "")}`;
    }
    case "printed": {
      const name = withRequest ? ` ${entry.details.requestName || "a request with no name"}` : "";
      return entry.details.via === "print" ? `printed${name}` : `marked${name || " it"} as printed`;
    }
    case "unprinted":
      return `marked${withRequest ? ` ${entry.details.requestName || "a request with no name"}` : " it"} as not printed`;
    case "archived":
      return `archived${withRequest ? ` ${entry.details.requestName || "a request with no name"}` : " it"}`;
    case "unarchived":
      return `moved${withRequest ? ` ${entry.details.requestName || "a request with no name"}` : " it"} back to the main list`;
    case "note_added":
      return `added a note${on(entry.details.requestName)}`;
    case "note_edited":
      return `edited a note${on(entry.details.requestName)}`;
    case "note_deleted": {
      const d = entry.details;
      return `deleted ${d.author === entry.actor ? "their" : `${d.author}’s`} note${on(d.requestName)}`;
    }
    case "status_list_changed":
      return `edited the status list: ${listSummary(entry.details)}`;
    case "delivery_list_changed":
      return `edited the delivery list: ${listSummary(entry.details)}`;
  }
}

/** Note text to show under the line, if any. */
export function entryQuote(entry: AuditEntry): { label?: string; text: string }[] {
  switch (entry.action) {
    case "note_added":
    case "note_deleted":
      return [{ text: entry.details.body }];
    case "note_edited":
      return [
        { label: "Before", text: entry.details.from },
        { label: "After", text: entry.details.to },
      ];
    default:
      return [];
  }
}
