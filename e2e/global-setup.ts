import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { supabase } from "./env";

const DB_URL = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

/** Runs a SQL file on the local test database, with psql if installed, otherwise inside the database container. */
function runSql(file: string) {
  const sql = readFileSync(file, "utf8");
  try {
    execSync(`psql "${DB_URL}" -q -v ON_ERROR_STOP=1`, { input: sql, stdio: ["pipe", "ignore", "pipe"] });
  } catch {
    execSync("docker exec -i supabase_db_airbuddy psql -U postgres -d postgres -q -v ON_ERROR_STOP=1", { input: sql, stdio: ["pipe", "ignore", "inherit"] });
  }
}

export default async function globalSetup() {
  if (!supabase.publishableKey) {
    throw new Error("The local Supabase isn't running. Start it with `npx supabase start` (needs Docker), then run the tests again.");
  }
  runSql("e2e/db/test-overrides.sql");
}
