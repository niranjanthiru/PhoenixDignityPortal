// Shared with the browser, so this can't import anything server-only.
import type { ListOption } from "@/lib/chip-colors";

export type Assignee = ListOption;

export type RequestAssignmentInfo = {
  assigneeId: number | null;
  assignmentUpdatedAt: string | null;
  assignmentUpdatedBy: string | null;
};

export const UNASSIGNED: RequestAssignmentInfo = {
  assigneeId: null,
  assignmentUpdatedAt: null,
  assignmentUpdatedBy: null,
};
