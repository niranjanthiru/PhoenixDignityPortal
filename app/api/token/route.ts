import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { issueAccessToken } from "@/lib/access-token";

// Exchanges the Auth.js session cookie for a short-lived bearer token.
export async function POST() {
  const session = await auth();
  const email = session?.user?.email;
  const role = session?.user?.role;
  if (!email || !role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { token, expiresAt } = await issueAccessToken({ email, role });
  return NextResponse.json(
    { token, expiresAt },
    { headers: { "Cache-Control": "no-store" } },
  );
}
