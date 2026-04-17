import "server-only";
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { requireEnv } from "@/lib/sheets";

let client: NeonQueryFunction<false, false> | null = null;

/** Neon's HTTP driver: each query is one stateless request, which suits serverless. */
export function getSql() {
  client ??= neon(requireEnv("DATABASE_URL"));
  return client;
}
