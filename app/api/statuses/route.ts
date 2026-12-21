import { NextResponse } from "next/server";
import { authenticate } from "@/lib/api-auth";
import { diffList, recordActivity } from "@/lib/audit";
import { parseOptionList } from "@/lib/option-list";
import { listStatuses, replaceStatuses } from "@/lib/request-status";

const noStore = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const caller = await authenticate(request);
  if (caller instanceof Response) return caller;

  return NextResponse.json({ statuses: await listStatuses() }, { headers: noStore });
}

// Replaces the whole list (the editor saves everything at once). Exactly one
// status must be the default.
export async function PUT(request: Request) {
  const caller = await authenticate(request);
  if (caller instanceof Response) return caller;

  const body = await request.json().catch(() => null);
  const list = parseOptionList(body?.statuses, { requireDefault: true });
  if (typeof list === "string") {
    return NextResponse.json({ error: list }, { status: 400 });
  }
  const before = await listStatuses();
  const statuses = await replaceStatuses(list);
  await recordActivity({ actor: caller.email, action: "status_list_changed", details: diffList(before, list, statuses) });
  return NextResponse.json({ statuses }, { headers: noStore });
}
