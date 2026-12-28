import { NextResponse } from "next/server";
import { authenticate } from "@/lib/api-auth";
import { setArchived } from "@/lib/archived";
import { assigneeExists, listAssignees, setAssignment } from "@/lib/assignees";
import { recordActivity } from "@/lib/audit";
import { getCareRequest } from "@/lib/care-requests";
import { setPrinted } from "@/lib/printed";
import { listStatuses, setRequestStatus, statusExists } from "@/lib/request-status";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Context) {
  const caller = await authenticate(request);
  if (caller instanceof Response) return caller;

  const careRequest = await getCareRequest((await params).id);
  if (!careRequest) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json(careRequest, { headers: { "Cache-Control": "no-store" } });
}

const badRequest = (error: string) => NextResponse.json({ error }, { status: 400 });

// Body: any of { statusId } (a request_statuses id), { assigneeId } (a
// delivery_assignees id, or null to unassign), { printed } and { archived }
// (true or false).
export async function PATCH(request: Request, { params }: Context) {
  const caller = await authenticate(request);
  if (caller instanceof Response) return caller;

  const body = await request.json().catch(() => null);
  const hasStatus = body !== null && typeof body === "object" && "statusId" in body;
  const hasAssignee = body !== null && typeof body === "object" && "assigneeId" in body;
  const hasPrinted = body !== null && typeof body === "object" && "printed" in body;
  const hasArchived = body !== null && typeof body === "object" && "archived" in body;
  if (!hasStatus && !hasAssignee && !hasPrinted && !hasArchived) {
    return badRequest("Send a statusId, an assigneeId, printed or archived");
  }
  if (hasPrinted && typeof body.printed !== "boolean") return badRequest("printed must be true or false");
  if (hasArchived && typeof body.archived !== "boolean") return badRequest("archived must be true or false");
  const statusId: unknown = body?.statusId;
  if (hasStatus) {
    if (!(Number.isInteger(statusId) && (statusId as number) > 0)) {
      return badRequest("statusId must be a status list id");
    }
    if (!(await statusExists(statusId as number))) {
      return badRequest("That status is no longer in the list");
    }
  }
  const assigneeId: unknown = body?.assigneeId;
  if (hasAssignee && assigneeId !== null) {
    if (!(Number.isInteger(assigneeId) && (assigneeId as number) > 0)) {
      return badRequest("assigneeId must be a delivery list id or null");
    }
    if (!(await assigneeExists(assigneeId as number))) {
      return badRequest("That person is no longer on the delivery list");
    }
  }

  const careRequest = await getCareRequest((await params).id);
  if (!careRequest) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const [statusInfo, assignmentInfo, printInfo, archived] = await Promise.all([
    hasStatus ? setRequestStatus(careRequest.id, statusId as number, caller.email) : null,
    hasAssignee ? setAssignment(careRequest.id, assigneeId as number | null, caller.email) : null,
    hasPrinted ? setPrinted(careRequest.id, body.printed, caller.email) : null,
    hasArchived ? setArchived([careRequest.id], body.archived, caller.email) : null,
  ]);

  // careRequest holds the values from before the change. Setting something to
  // what it already was isn't recorded.
  const statusChanged = hasStatus && statusId !== careRequest.statusId;
  const assigneeChanged = hasAssignee && assigneeId !== careRequest.assigneeId;
  const printedChanged = hasPrinted && body.printed !== (careRequest.printedAt !== null);
  const archivedChanged = hasArchived && body.archived !== (careRequest.archivedAt !== null);
  const [statuses, assignees] = await Promise.all([
    statusChanged ? listStatuses() : [],
    assigneeChanged ? listAssignees() : [],
  ]);
  const statusName = (id: unknown) => statuses.find((s) => s.id === id)?.name ?? null;
  const assigneeName = (id: unknown) => assignees.find((a) => a.id === id)?.name ?? null;
  const base = { actor: caller.email, requestId: careRequest.id };
  const requestName = careRequest.name;
  await recordActivity(
    ...(statusChanged
      ? [{
          ...base,
          action: "status_changed" as const,
          details: { requestName, from: statusName(careRequest.statusId), to: statusName(statusId) ?? "" },
        }]
      : []),
    ...(assigneeChanged
      ? [{
          ...base,
          action: "assignment_changed" as const,
          details: { requestName, from: assigneeName(careRequest.assigneeId), to: assigneeName(assigneeId) },
        }]
      : []),
    ...(printedChanged
      ? [body.printed
          ? { ...base, action: "printed" as const, details: { requestName, via: "manual" as const } }
          : { ...base, action: "unprinted" as const, details: { requestName } }]
      : []),
    ...(archivedChanged
      ? [{ ...base, action: body.archived ? ("archived" as const) : ("unarchived" as const), details: { requestName } }]
      : []),
  );
  return NextResponse.json(
    { id: careRequest.id, ...statusInfo, ...assignmentInfo, ...printInfo, ...archived?.[0]?.info },
    { headers: { "Cache-Control": "no-store" } },
  );
}
