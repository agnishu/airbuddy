import { NextResponse } from "next/server";
import { supabaseSecretKey } from "@/lib/supabase/env";
import { createServiceClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * For an uptime monitor (e.g. UptimeRobot): 200 when the site and the database both answer,
 * 503 when the database doesn't. Says nothing else, so it is safe to leave public.
 */
export async function GET() {
  let db = false;
  if (supabaseSecretKey()) {
    try {
      const { error } = await createServiceClient().from("daily_stats").select("day").limit(1);
      db = !error;
    } catch {
      db = false;
    }
  }
  return NextResponse.json({ ok: db }, { status: db ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
