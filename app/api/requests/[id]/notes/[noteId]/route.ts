import { NextResponse } from "next/server";
import { authenticate } from "@/lib/api-auth";
import { recordActivity } from "@/lib/audit";
import { getRequestNames } from "@/lib/care-requests";
import { checkNoteBody } from "@/lib/note-values";
import { deleteNote, editNote } from "@/lib/notes";

type Context = { params: Promise<{ id: string; noteId: string }> };

const NO_STORE = { "Cache-Control": "no-store" };
const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404 });

const nameOf = async (requestId: string) => (await getRequestNames([requestId])).get(requestId) ?? "";

function parseNoteId(value: string) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// Body: { body } (the new text). Only the author can edit a note.
export async function PATCH(request: Request, { params }: Context) {
  const caller = await authenticate(request);
  if (caller instanceof Response) return caller;

  const { id, noteId } = await params;
  const parsedId = parseNoteId(noteId);
  if (parsedId === null) return notFound();

  const checked = checkNoteBody((await request.json().catch(() => null))?.body);
  if ("error" in checked) return NextResponse.json({ error: checked.error }, { status: 400 });

  const result = await editNote(id, parsedId, checked.body, caller);
  if (result === null) return notFound();
  if (result === "forbidden") {
    return NextResponse.json({ error: "Only the person who wrote a note can edit it" }, { status: 403 });
  }
  if (result.previousBody !== result.note.body) {
    await recordActivity({
      actor: caller.email,
      action: "note_edited",
      requestId: id,
      details: { requestName: await nameOf(id), noteId: parsedId, from: result.previousBody, to: result.note.body },
    });
  }
  return NextResponse.json({ note: result.note }, { headers: NO_STORE });
}

// The author or an admin can delete a note.
export async function DELETE(request: Request, { params }: Context) {
  const caller = await authenticate(request);
  if (caller instanceof Response) return caller;

  const { id, noteId } = await params;
  const parsedId = parseNoteId(noteId);
  if (parsedId === null) return notFound();

  const result = await deleteNote(id, parsedId, caller);
  if (result === null) return notFound();
  if (result === "forbidden") {
    return NextResponse.json({ error: "Only the person who wrote a note, or an admin, can delete it" }, { status: 403 });
  }
  await recordActivity({
    actor: caller.email,
    action: "note_deleted",
    requestId: id,
    details: { requestName: await nameOf(id), noteId: parsedId, body: result.body, author: result.author },
  });
  return new NextResponse(null, { status: 204 });
}
