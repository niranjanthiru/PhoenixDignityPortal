import { NextResponse } from "next/server";
import { authenticate } from "@/lib/api-auth";
import { diffList, recordActivity } from "@/lib/audit";
import { listAssignees, replaceAssignees } from "@/lib/assignees";
import { parseOptionList } from "@/lib/option-list";

const noStore = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const caller = await authenticate(request);
  if (caller instanceof Response) return caller;

  return NextResponse.json({ assignees: await listAssignees() }, { headers: noStore });
}

// Replaces the whole list (the editor saves everything at once).
export async function PUT(request: Request) {
  const caller = await authenticate(request);
  if (caller instanceof Response) return caller;

  const body = await request.json().catch(() => null);
  const list = parseOptionList(body?.assignees);
  if (typeof list === "string") {
    return NextResponse.json({ error: list }, { status: 400 });
  }
  const before = await listAssignees();
  const assignees = await replaceAssignees(list);
  await recordActivity({ actor: caller.email, action: "delivery_list_changed", details: diffList(before, list, assignees) });
  return NextResponse.json({ assignees }, { headers: noStore });
}
