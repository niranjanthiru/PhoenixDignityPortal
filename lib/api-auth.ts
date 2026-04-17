import "server-only";
import { NextResponse } from "next/server";
import { verifyAccessToken, type AccessTokenClaims } from "@/lib/access-token";

/**
 * Checks the request's `Authorization: Bearer <token>` header. Returns the
 * caller's claims, or a 401/403 response to return as-is:
 *
 *   const caller = await authenticate(request, ["admin"]);
 *   if (caller instanceof Response) return caller;
 */
export async function authenticate(
  request: Request,
  allowedRoles?: string[],
): Promise<AccessTokenClaims | Response> {
  const header = request.headers.get("authorization");
  const token = header?.match(/^Bearer (.+)$/i)?.[1];
  const claims = token ? await verifyAccessToken(token) : null;

  if (!claims) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "WWW-Authenticate": "Bearer" } },
    );
  }
  if (allowedRoles && !allowedRoles.includes(claims.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return claims;
}
