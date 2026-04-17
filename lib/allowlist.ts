import "server-only";
import { getSheetValues, requireEnv } from "@/lib/sheets";

// Each row of GOOGLE_SHEET_RANGE is "email | role". Rows whose first cell
// doesn't look like an email (e.g. a header row) or that have no role are
// ignored, so those users can't sign in.
const CACHE_TTL_MS = 60_000;

let cache: { roles: Map<string, string>; fetchedAt: number } | null = null;

async function fetchRoles(): Promise<Map<string, string>> {
  const rows = await getSheetValues(
    requireEnv("GOOGLE_SHEET_ID"),
    process.env.GOOGLE_SHEET_RANGE ?? "A:B",
  );

  const roles = new Map<string, string>();
  for (const row of rows) {
    const email = row[0]?.trim().toLowerCase();
    const role = row[1]?.trim().toLowerCase();
    if (email?.includes("@") && role) roles.set(email, role);
  }
  return roles;
}

async function getRoles(): Promise<Map<string, string>> {
  if (cache && Date.now() - cache.fetchedAt < CACHE_TTL_MS) return cache.roles;
  const roles = await fetchRoles();
  cache = { roles, fetchedAt: Date.now() };
  return roles;
}

/**
 * Returns the user's role, or null if they aren't on the sheet.
 * Throws if the sheet can't be read, so callers decide how to fail.
 */
export async function getUserRole(email: string): Promise<string | null> {
  const roles = await getRoles();
  return roles.get(email.trim().toLowerCase()) ?? null;
}
