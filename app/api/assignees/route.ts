import { NextResponse } from "next/server";
import { authenticate } from "@/lib/api-auth";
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
  return NextResponse.json({ assignees: await replaceAssignees(list) }, { headers: noStore });
}
