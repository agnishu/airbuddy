import { after, NextResponse } from "next/server";
import { deliverPending } from "@/lib/push";
import { createClient, currentUser } from "@/lib/supabase/server";

// The app calls this right after an action in the browser (a chat message, a ride plan,
// a booking) so the other rider's phone is alerted straight away.
export async function POST() {
  const supabase = await createClient();
  if (!(await currentUser(supabase))) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  after(deliverPending);
  return NextResponse.json({ ok: true }, { status: 202 });
}
