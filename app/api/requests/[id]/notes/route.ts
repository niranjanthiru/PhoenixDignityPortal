import { NextResponse } from "next/server";
import { authenticate } from "@/lib/api-auth";
import { existingRequestIds } from "@/lib/care-requests";
import { checkNoteBody } from "@/lib/note-values";
import { addNote, listNotes } from "@/lib/notes";

type Context = { params: Promise<{ id: string }> };

const NO_STORE = { "Cache-Control": "no-store" };

async function requestExists(id: string) {
  return (await existingRequestIds([id])).length > 0;
}

/** The request's notes, oldest first. */
export async function GET(request: Request, { params }: Context) {
  const caller = await authenticate(request);
  if (caller instanceof Response) return caller;

  const { id } = await params;
  if (!(await requestExists(id))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ notes: await listNotes(id, caller) }, { headers: NO_STORE });
}

// Body: { body } (the note text).
export async function POST(request: Request, { params }: Context) {
  const caller = await authenticate(request);
  if (caller instanceof Response) return caller;

  const checked = checkNoteBody((await request.json().catch(() => null))?.body);
  if ("error" in checked) return NextResponse.json({ error: checked.error }, { status: 400 });

  const { id } = await params;
  if (!(await requestExists(id))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const note = await addNote(id, checked.body, caller);
  return NextResponse.json({ note }, { status: 201, headers: NO_STORE });
}
