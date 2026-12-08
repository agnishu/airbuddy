import "server-only";
import { logError } from "@/lib/errorLog";
import { LIMIT_NAMES, resolveLimit, settingKey, type LimitName, type ResolvedLimit } from "@/lib/limits";
import { createServiceClient } from "@/lib/supabase/server";

/** One limit, as the admin set it on the dashboard, else from Vercel, else the default. Never throws. */
export async function getLimit(name: LimitName): Promise<number> {
  const { data, error } = await createServiceClient().from("app_settings").select("value").eq("key", settingKey(name)).maybeSingle();
  if (error) await logError(`[limits] Couldn't read the ${name} limit, using the Vercel value:`, error.message);
  return resolveLimit(name, error ? null : data?.value, process.env).value;
}

/** Every limit with where its value comes from, for the dashboard. */
export async function getAllLimits(): Promise<Record<LimitName, ResolvedLimit>> {
  const { data, error } = await createServiceClient().from("app_settings").select("key, value").in("key", LIMIT_NAMES.map(settingKey));
  if (error) await logError("[limits] Couldn't read the limits, using the Vercel values:", error.message);
  const saved = new Map((data ?? []).map((r) => [r.key as string, r.value as string]));
  return Object.fromEntries(LIMIT_NAMES.map((n) => [n, resolveLimit(n, saved.get(settingKey(n)), process.env)])) as Record<LimitName, ResolvedLimit>;
}

/** Saves a limit (null goes back to the Vercel value or default). Takes effect on the next request. */
export async function saveLimit(name: LimitName, value: number | null): Promise<boolean> {
  const db = createServiceClient().from("app_settings");
  const { error } =
    value == null
      ? await db.delete().eq("key", settingKey(name))
      : await db.upsert({ key: settingKey(name), value: String(value), updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) await logError(`[admin] Couldn't save the ${name} limit:`, error.message);
  return !error;
}
