# Phoenix Dignity Portal

A [Next.js](https://nextjs.org) 16 app (App Router, TypeScript, Tailwind CSS v4).

## Getting started

Node.js is managed with [Volta](https://volta.sh) and pinned to 24.15.0 in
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
| `GET /api/requests` | Summary of every care package request, newest first |
| `GET /api/requests/:row` | Every answered question for one request (`row` is its sheet row) |
