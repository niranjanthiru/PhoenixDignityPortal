import "server-only";
import { SignJWT, jwtVerify } from "jose";

// Bearer tokens the frontend sends to our API routes, minted from the Auth.js
// session by /api/token. The role is the one read from the sheet at sign-in.
const ISSUER = "phoenix-dignity-portal";
const AUDIENCE = "phoenix-dignity-portal:api";
export const ACCESS_TOKEN_TTL_SECONDS = 2 * 60 * 60;

export type AccessTokenClaims = {
  email: string;
  role: string;
};

function getSecret(): Uint8Array {
  const secret = process.env.AUTH_JWT_SECRET;
  if (!secret) throw new Error("Missing environment variable AUTH_JWT_SECRET");
  return new TextEncoder().encode(secret);
}

export async function issueAccessToken(claims: AccessTokenClaims) {
  const expiresAt = Math.floor(Date.now() / 1000) + ACCESS_TOKEN_TTL_SECONDS;
  const token = await new SignJWT({ role: claims.role })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(claims.email)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(getSecret());
  return { token, expiresAt };
}

/** Returns the claims, or null if the token is invalid or expired. */
export async function verifyAccessToken(token: string): Promise<AccessTokenClaims | null> {
  try {
    const { payload } = await jwtVerify(token, getSecret(), {
      issuer: ISSUER,
      audience: AUDIENCE,
      algorithms: ["HS256"],
    });
    if (typeof payload.sub !== "string" || typeof payload.role !== "string") return null;
    return { email: payload.sub, role: payload.role };
  } catch {
    return null;
  }
}
