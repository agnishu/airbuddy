import "server-only";
import { createClient } from "@supabase/supabase-js";
import { errorText } from "@/lib/errorText";
import { supabaseSecretKey, supabaseUrl } from "@/lib/supabase/env";

/**
 * console.error that also saves the error for the admin dashboard (kept 30 days).
 * Never throws: if the database can't be reached, the error is still in the Vercel logs.
 * Don't pass codes, keys or phone numbers.
 */
export async function logError(...args: unknown[]) {
  console.error(...args);
  const key = supabaseSecretKey();
  if (!supabaseUrl || !key) return;
  try {
    const db = createClient(supabaseUrl, key, { auth: { persistSession: false } });
    await db.from("app_errors").insert(errorText(args));
  } catch {
    // Nothing more to do; the console line above is the fallback.
  }
}
