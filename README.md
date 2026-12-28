# Phoenix Dignity Portal

A [Next.js](https://nextjs.org) 16 app (App Router, TypeScript, Tailwind CSS v4).

## Getting started

Node.js is managed with [Volta](https://volta.sh) and pinned to 26.15.1 in
`package.json`.

```bash
npm install
cp .env.example .env.local   # then fill it in (see below)
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Sign-in

Users sign in with Google ([Auth.js](https://authjs.dev) v5). Only emails listed
in a Google Sheet, with a role, can sign in. The sheet is only checked at
sign-in: after that the session (and the role in it) is trusted until it expires
or the user signs out, so removing someone from the sheet or changing their role
takes effect at their next sign-in.

### 1. Google OAuth client

1. In the [Google Cloud Console](https://console.cloud.google.com), go to
   **APIs & Services > Credentials > Create credentials > OAuth client ID**.
2. Application type: **Web application**.
3. Authorized redirect URI: `http://localhost:3000/api/auth/callback/google`
   (add your production URL's equivalent too).
4. Put the client ID and secret in `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`.
5. Generate `AUTH_SECRET` with `npx auth secret`.

### 2. Access-list sheet

1. Enable the **Google Sheets API** in the same Cloud project.
2. Create a service account and download a JSON key. Copy `client_email` into
   `GOOGLE_SERVICE_ACCOUNT_EMAIL` and `private_key` into
   `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`.
3. Create a sheet with an email in column A and a role in column B on each row
   (a header row is fine), and share it with the service account email as a
   **Viewer**. Rows without a role are ignored.
4. Set `GOOGLE_SHEET_ID` from the sheet URL, and `GOOGLE_SHEET_RANGE` if the
   tab isn't called `Sheet1`.
5. Generate `AUTH_JWT_SECRET` with `openssl rand -base64 32`.

Email matching is case-insensitive. If the sheet can't be read, sign-in is
refused.

### 3. Care package requests sheet

The home page lists responses from the Care Package Intake Form, read from
`REQUESTS_SHEET_ID` (tab `REQUESTS_SHEET_RANGE`, default `'All responses'`).
Share that sheet with the service account as a **Viewer** as well. Rows are
re-read from the sheet at most once a minute.

### 4. Status and delivery database

Each request's status and delivery assignment are stored in
[Neon](https://neon.tech) Postgres, keyed by the request's id; the form answers
stay in the sheet. Anyone signed in can change them from the dropdowns on the
home page or in a request's details.

Both dropdowns' lists are editable from the app (**Edit list** at the bottom of
either dropdown): rename, recolour, reorder, add and remove items. Renaming keeps
the requests using an item. In the status list, the starred status is the
default, shown for requests nobody has set (initially `NEED TO TEXT YET`);
removing a status puts its requests back on the default. Removing someone from
the delivery list unassigns their requests.

Notes on a request (in its details) are stored there too. Anyone signed in can
add one; only the author can edit it, and the author or an admin can delete it.
The list shows how many notes each request has.

Requests that don't need handling (duplicates, spam, ones that no longer apply)
can be archived: select them and choose **Archive** in the selection bar, or use
**Archive** in a request's details. They move from the **Active** list to
**Archived**, and can be unarchived the same way. Nothing is deleted, and new
form responses always start out active.

1. Copy the Neon connection string into `DATABASE_URL`. Vercel's Neon integration
   sets it on deployments, and `vercel env pull .env.local` fetches it locally.
2. Run `npm run db:migrate` to create the tables (safe to run repeatedly). The
   first run also fills both lists with the statuses and names from the sheet,
   and moves statuses saved by earlier versions over to the editable list.

A request's id is its form timestamp (e.g. `2026-10-22T07:51:50`), so rows can be
sorted or deleted safely. Don't edit the Timestamp column: that request would lose
its status. Two requests submitted in the same second get ids told apart by a
suffix (`2026-10-22T07:51:50~2`) based on their order in the sheet, and a row with
no usable timestamp falls back to `row-<number>`; those two cases do depend on
row order.

### Activity log (audit trail)

Everything people do is recorded in the `audit_log` table: sign-ins (including
refused ones and why), sign-outs, status and delivery changes, printing and
marking as printed, archiving and unarchiving, notes added, edited or deleted
(with the text), and edits to
either dropdown list. Each entry keeps the names as they were at the time, so it
stays readable after a list item is renamed. The table is append-only: a
database trigger rejects any update or delete.

Admins see the whole log on the **Activity** page (filter by person, kind of
activity, date or request). Everyone can open a request's **History** at the
bottom of its details. Entries are written after the change is saved; if writing
one fails, the error is logged on the server and the change still goes through.

### 5. Maps (optional)

Select requests with the row checkboxes to get Google Maps route links (up to
10 stops each, no setup needed) and a **Map image**: one PNG with numbered pins
and the matching addresses, to download, copy or share.

The map image needs a server-side `GOOGLE_MAPS_API_KEY`: in Google Cloud
Console enable the **Geocoding API** and **Maps Static API**, create an API key,
and restrict it to those two APIs. Addresses are geocoded once per server
process and cached in memory.

## Calling API routes from the frontend

Client components call `/api/*` routes with `apiFetch` from `lib/api-client.ts`.
It exchanges the session cookie for a 2-hour signed JWT (`POST /api/token`),
keeps it in memory, refreshes it before it expires, and sends it as
`Authorization: Bearer <token>`. The token carries the user's email (`sub`) and
`role`.

```tsx
"use client";
import { apiFetch } from "@/lib/api-client";

const res = await apiFetch("/api/me");
```

In a route handler, check the token (and optionally the role) with
`authenticate` from `lib/api-auth.ts`. It returns the caller's claims, or a
401/403 response:

```ts
import { authenticate } from "@/lib/api-auth";

export async function GET(request: Request) {
  const caller = await authenticate(request, ["admin"]);
  if (caller instanceof Response) return caller;
  // caller.email, caller.role
}
```

Roles are compared in lowercase.

### API routes

| Route | Returns |
| --- | --- |
| `POST /api/token` | A bearer token for the signed-in user (session cookie required) |
| `GET /api/me` | The caller's email and role |
| `GET /api/requests` | Summary of every care package request with its status and delivery assignment, newest first |
| `GET /api/requests/:id` | Status and every answered question for one request (`id` comes from the list) |
| `PATCH /api/requests/:id` | Sets the status (`{ "statusId": 5 }`), delivery assignment (`{ "assigneeId": 3 }`, or `null` to unassign), printed state (`{ "printed": true }`) and/or archived state (`{ "archived": true }`), returning who changed it and when |
| `POST /api/requests/details` | Every answered question for several requests (`{ "ids": [...] }`), in order; used for printing |
| `POST /api/requests/printed` | Marks requests as printed now (`{ "ids": [...] }`); the app calls it when printing a selection |
| `POST /api/requests/archived` | Archives requests (`{ "ids": [...], "archived": true }`) or puts them back on the main list (`"archived": false`); archiving one that's already archived keeps its original time |
| `POST /api/route-map` | Map image for `{ "ids": [...] }` (request ids in route order): a Google static map plus each stop's pin position, for the browser to draw numbered pins and the address list on. Needs `GOOGLE_MAPS_API_KEY` |
| `GET /api/requests/:id/notes` | The request's notes, oldest first; each says whether the caller wrote it (`mine`) and can delete it (`canDelete`) |
| `POST /api/requests/:id/notes` | Adds a note (`{ "body": "..." }`, up to 5,000 characters) as the caller |
| `PATCH /api/requests/:id/notes/:noteId` | Edits a note's text (`{ "body": "..." }`); only its author can |
| `DELETE /api/requests/:id/notes/:noteId` | Deletes a note; its author or an admin can |
| `GET /api/activity` | The audit trail, newest first (admins only). Optional `actor`, `action` (repeatable), `requestId`, `since`/`until` (ISO timestamps, `until` exclusive), `before` (an entry id, for the next page) and `limit` (default 50, at most 200); also returns everyone in the log as `actors` |
| `GET /api/requests/:id/activity` | One request's latest 100 audit entries, newest first |
| `GET /api/statuses` | The status list, in order; `isDefault` marks the status shown for requests nobody has set |
| `PUT /api/statuses` | Replaces the status list (`{ "statuses": [{ "id"?, "name", "color", "isDefault" }] }`, exactly one default); requests on removed statuses go back to the default |
| `GET /api/assignees` | The delivery list, in order |
| `PUT /api/assignees` | Replaces the delivery list (`{ "assignees": [{ "id"?, "name", "color" }] }`); people left out are removed and their requests unassigned |
