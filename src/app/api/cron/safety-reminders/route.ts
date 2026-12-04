import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/cronAuth";
import { deliverPending } from "@/lib/push";
import { supabaseSecretKey } from "@/lib/supabase/env";
import { createServiceClient } from "@/lib/supabase/server";
import { logError } from "@/lib/errorLog";

// Supabase pg_cron calls this every 5 minutes (see the ride_safety_schedule migration).
// Riders on a confirmed ride get a safety reminder about 30 minutes before pickup.

async function run(request: Request) {
  if (!cronAuthorized(request)) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  if (!supabaseSecretKey()) return NextResponse.json({ error: "Supabase secret key missing." }, { status: 500 });

  const { data, error } = await createServiceClient().rpc("queue_safety_reminders");
  if (error) {
    await logError("[safety-reminders] couldn't queue reminders:", error.message);
    return NextResponse.json({ error: "Couldn't queue reminders." }, { status: 500 });
  }
  const rides = Number(data ?? 0);
  if (rides) await deliverPending();
  return NextResponse.json({ rides });
}

export const GET = run;
export const POST = run;
