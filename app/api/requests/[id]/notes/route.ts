import { NextResponse } from "next/server";
import { authenticate } from "@/lib/api-auth";
import { recordActivity } from "@/lib/audit";
import { getRequestNames } from "@/lib/care-requests";
import { checkNoteBody } from "@/lib/note-values";
import { addNote, listNotes } from "@/lib/notes";

type Context = { params: Promise<{ id: string }> };

const NO_STORE = { "Cache-Control": "no-store" };

/** The request's name, or null if there's no such request. */
async function requestName(id: string) {
  return (await getRequestNames([id])).get(id) ?? null;
}

/** The request's notes, oldest first. */
export async function GET(request: Request, { params }: Context) {
  const caller = await authenticate(request);
  if (caller instanceof Response) return caller;

  const { id } = await params;
  if ((await requestName(id)) === null) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ notes: await listNotes(id, caller) }, { headers: NO_STORE });
}

// Body: { body } (the note text).
export async function POST(request: Request, { params }: Context) {
  const caller = await authenticate(request);
  if (caller instanceof Response) return caller;

  const checked = checkNoteBody((await request.json().catch(() => null))?.body);
  if ("error" in checked) return NextResponse.json({ error: checked.error }, { status: 400 });

  const { id } = await params;
  const name = await requestName(id);
  if (name === null) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const note = await addNote(id, checked.body, caller);
  await recordActivity({
    actor: caller.email,
    action: "note_added",
    requestId: id,
    details: { requestName: name, noteId: note.id, body: note.body },
  });
  return NextResponse.json({ note }, { status: 201, headers: NO_STORE });
}
