import "server-only";
import { JWT } from "google-auth-library";

let client: JWT | null = null;

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

function getClient(): JWT {
  client ??= new JWT({
    email: requireEnv("GOOGLE_SERVICE_ACCOUNT_EMAIL"),
    key: requireEnv("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY").replace(/\\n/g, "\n"),
    scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"],
  });
  return client;
}

/** Reads a range with the service account. The sheet must be shared with it. */
export async function getSheetValues(sheetId: string, range: string): Promise<string[][]> {
  const res = await getClient().request<{ values?: string[][] }>({
    url: `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${encodeURIComponent(range)}`,
  });
  return res.data.values ?? [];
}
