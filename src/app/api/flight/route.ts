import { NextResponse, type NextRequest } from "next/server";
import { FlightLookupError, lookupFlight } from "@/lib/flights";
import { createClient, currentUser } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const user = await currentUser(supabase);
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  const number = request.nextUrl.searchParams.get("number") ?? "";
  const date = request.nextUrl.searchParams.get("date") ?? "";
  // Set when the flight was picked on Find my flight: the board already has it.
  const from = request.nextUrl.searchParams.get("from");
  const to = request.nextUrl.searchParams.get("to");
  const route = from && to ? { from, to } : undefined;
  try {
    return NextResponse.json({ flights: await lookupFlight(number, date, user.id, { route }) });
  } catch (e) {
    const message = e instanceof FlightLookupError ? e.message : "Flight lookup failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
