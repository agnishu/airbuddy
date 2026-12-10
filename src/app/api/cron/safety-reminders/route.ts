import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/cronAuth";
import { deliverPending } from "@/lib/push";
import { supabaseSecretKey } from "@/lib/supabase/env";
import { createServiceClient } from "@/lib/supabase/server";
import { logError } from "@/lib/errorLog";

// Supabase pg_cron calls this every 5 minutes (see the ride_safety_schedule migration).
// Riders on a confirmed ride get a safety reminder about 30 minutes before pickup,
// and about 3 hours after pickup they're asked to rate the ride.

async function run(request: Request) {
  if (!cronAuthorized(request)) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  if (!supabaseSecretKey()) return NextResponse.json({ error: "Supabase secret key missing." }, { status: 500 });

  const { data, error } = await createServiceClient().rpc("queue_safety_reminders");
  if (error) {
    await logError("[safety-reminders] couldn't queue reminders:", error.message);
    return NextResponse.json({ error: "Couldn't queue reminders." }, { status: 500 });
  }
  const rides = Number(data ?? 0);

  // About 3 hours after pickup, "How was your ride?". Skipped quietly until the 2026-12-10 ratings SQL is run.
  const rated = await createServiceClient().rpc("queue_rating_reminders");
  if (rated.error && rated.error.code !== "PGRST202") await logError("[safety-reminders] couldn't queue rating reminders:", rated.error.message);
  const ratingRides = Number(rated.data ?? 0);

  if (rides || ratingRides) await deliverPending();
  return NextResponse.json({ rides, ratingRides });
}

export const GET = run;
export const POST = run;
