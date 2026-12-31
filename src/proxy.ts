import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { AD_COOKIE, AD_COOKIE_MAX_AGE, adSourceFromParams, encodeAdSource } from "@/lib/adSource";
import { isSupabaseConfigured, supabasePublishableKey, supabaseSecretKey, supabaseUrl } from "@/lib/supabase/env";

const publicPaths = ["/", "/login", "/auth/callback", "/privacy", "/terms", "/contact"];

// Refreshes the Supabase session cookie on every request and keeps
// signed-out visitors on public pages.
export async function proxy(request: NextRequest, event: NextFetchEvent) {
  return rememberAd(request, await route(request), event);
}

/**
 * A visitor arriving from a tagged ad link (?utm_source=…): remember the first such visit in a
 * cookie for 30 days, so the sign-up can be credited to that ad, and count the visit.
 */
function rememberAd(request: NextRequest, response: NextResponse, event: NextFetchEvent) {
  if (request.method !== "GET" || request.cookies.has(AD_COOKIE) || request.nextUrl.pathname.startsWith("/api/")) return response;
  if (request.headers.get("next-router-prefetch") || request.headers.get("purpose") === "prefetch") return response;
  const ad = adSourceFromParams(request.nextUrl.searchParams);
  if (!ad) return response;
  response.cookies.set(AD_COOKIE, encodeAdSource(ad), { maxAge: AD_COOKIE_MAX_AGE, httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:", path: "/" });
  const key = supabaseSecretKey();
  if (isSupabaseConfigured && key) {
    event.waitUntil(
      fetch(`${supabaseUrl}/rest/v1/ad_landings`, {
        method: "POST",
        headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify(ad),
        signal: AbortSignal.timeout(3000),
      }).catch(() => {}),
    );
  }
  return response;
}

async function route(request: NextRequest) {
  // Without Supabase settings every request would crash. Send visitors to the
  // home page, which explains that setup isn't finished.
  if (!isSupabaseConfigured) {
    if (request.nextUrl.pathname === "/" || request.nextUrl.pathname.startsWith("/api/")) return NextResponse.next();
    return NextResponse.redirect(new URL("/", request.url));
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(supabaseUrl, supabasePublishableKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value));
      },
    },
  });

  // Verifies the session token locally and refreshes it when it is about to expire.
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims?.sub ?? null;

  const path = request.nextUrl.pathname;
  if (!user && !publicPaths.includes(path) && !path.startsWith("/api/") && !path.startsWith("/invite/")) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    // Keep the query too, so a filled-in Add a trip link survives signing in.
    url.search = "";
    url.searchParams.set("next", path + request.nextUrl.search);
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon|apple-icon|manifest.webmanifest|sw\\.js|open\\.html|.*\\.(?:svg|png|jpg|webp|wasm|mjs)$).*)"],
};
