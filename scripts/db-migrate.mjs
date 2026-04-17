import { readFile } from "node:fs/promises";
import { neon } from "@neondatabase/serverless";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("Missing environment variable DATABASE_URL");
  process.exit(1);
}

// Neon's HTTP driver runs one statement per query, so split the schema on the
// semicolons that end a line, except inside $$-quoted blocks (DO ... $$;), and
// apply the statements together.
const schema = await readFile(new URL("../db/schema.sql", import.meta.url), "utf8");
const statements = [];
let current = "";
let inDollarQuote = false;
for (const line of schema.split("\n")) {
  current += line + "\n";
  if ((line.match(/\$\$/g) ?? []).length % 2 === 1) inDollarQuote = !inDollarQuote;
  if (!inDollarQuote && /;\s*$/.test(line)) {
    statements.push(current);
    current = "";
  }
}
statements.push(current);
const nonEmpty = statements
  .map((s) => s.trim().replace(/;$/, ""))
  .filter((s) => s.replace(/^--.*$/gm, "").trim());

const sql = neon(url);
await sql.transaction(nonEmpty.map((s) => sql.query(s)));
console.log("Database schema is up to date.");
