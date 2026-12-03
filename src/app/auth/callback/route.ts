import { NextResponse, type NextRequest } from "next/server";
import { isProfileComplete, PROFILE_FIELDS } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

// Google sends the rider back here with a one-time code, which we swap for a session.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/trips";
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/trips";
  // Linking Google to an account from Profile ("Link your Google account") comes back here too.
  const linking = searchParams.get("link") === "google";

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      if (linking) return NextResponse.redirect(`${origin}/profile?added=google`);
      const { data: profile } = await supabase.from("profiles").select(PROFILE_FIELDS).single();
      // New riders set up their profile first so same-gender matching can default correctly.
      return NextResponse.redirect(`${origin}${isProfileComplete(profile) ? safeNext : `/profile?next=${encodeURIComponent(safeNext)}`}`);
    }
  }
  if (linking) {
    // Supabase says identity_already_exists when that Google account already has its own Airbuddy account.
    const taken = searchParams.get("error_code") === "identity_already_exists" || /already linked/i.test(searchParams.get("error_description") ?? "");
    return NextResponse.redirect(`${origin}/profile?error=${taken ? "google_taken" : "google_link"}`);
  }
  return NextResponse.redirect(`${origin}/login?error=1`);
}
