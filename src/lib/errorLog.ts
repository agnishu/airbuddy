import "server-only";
import { createClient } from "@supabase/supabase-js";
import { errorText, spikeAlertBody } from "@/lib/errorText";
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
    const entry = errorText(args);
    await db.from("app_errors").insert(entry);
    // Many errors in a short time usually means something is broken for everyone: tell the admins.
    const { data: count } = await db.rpc("claim_error_alert");
    if (typeof count === "number") await sendSpikeAlert(count, entry);
  } catch {
    // Nothing more to do; the console line above is the fallback.
  }
}

async function sendSpikeAlert(count: number, latest: { source: string; message: string }) {
  // Loaded here because adminNotify and push log their own errors through this file.
  const [{ alertAdmins }, { deliverPending }] = await Promise.all([import("@/lib/adminNotify"), import("@/lib/push")]);
  await alertAdmins(
    "Errors are piling up",
    spikeAlertBody(count, latest),
    "/admin#errors",
    "error-spike",
  );
  await deliverPending();
}

/**
 * Notes something that went wrong for one rider (not a server fault) in the dashboard's error log,
 * so it can be traced later. Unlike logError it never sends an error-spike alert on its own.
 */
export async function logNote(...args: unknown[]) {
  console.warn(...args);
  const key = supabaseSecretKey();
  if (!supabaseUrl || !key) return;
  try {
    const db = createClient(supabaseUrl, key, { auth: { persistSession: false } });
    await db.from("app_errors").insert(errorText(args));
  } catch {
    // The console line above is the fallback.
  }
}
