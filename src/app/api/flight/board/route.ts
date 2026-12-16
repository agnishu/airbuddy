import { NextResponse, type NextRequest } from "next/server";
import { FlightLookupError, lookupBoard } from "@/lib/flights";
import { createClient, currentUser } from "@/lib/supabase/server";

/** Find my flight: an airport's departures or arrivals for half a day. */
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const user = await currentUser(supabase);
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  const q = request.nextUrl.searchParams;
  const direction = q.get("direction") === "from_airport" ? "from_airport" : "to_airport";
  const half = q.get("half") === "1" ? 1 : 0;
  try {
    const flights = await lookupBoard(q.get("airport") ?? "", q.get("date") ?? "", direction, half, user.id);
    return NextResponse.json({ flights });
  } catch (e) {
    const message = e instanceof FlightLookupError ? e.message : "Couldn't load the flight board.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
