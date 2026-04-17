import { NextResponse } from "next/server";
import { authenticate } from "@/lib/api-auth";
import { assigneeExists, setAssignment } from "@/lib/assignees";
import { getCareRequest } from "@/lib/care-requests";
import { setRequestStatus, statusExists } from "@/lib/request-status";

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

// Body: { statusId } (a request_statuses id) and/or { assigneeId } (a
// delivery_assignees id, or null to unassign).
export async function PATCH(request: Request, { params }: Context) {
  const caller = await authenticate(request);
  if (caller instanceof Response) return caller;

  const body = await request.json().catch(() => null);
  const hasStatus = body !== null && typeof body === "object" && "statusId" in body;
  const hasAssignee = body !== null && typeof body === "object" && "assigneeId" in body;
  if (!hasStatus && !hasAssignee) return badRequest("Send a statusId or an assigneeId");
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

  const [statusInfo, assignmentInfo] = await Promise.all([
    hasStatus ? setRequestStatus(careRequest.id, statusId as number, caller.email) : null,
    hasAssignee ? setAssignment(careRequest.id, assigneeId as number | null, caller.email) : null,
  ]);
  return NextResponse.json(
    { id: careRequest.id, ...statusInfo, ...assignmentInfo },
    { headers: { "Cache-Control": "no-store" } },
  );
}
