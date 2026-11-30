import "server-only";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { supabasePublishableKey, supabaseSecretKey, supabaseUrl } from "./env";

export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(supabaseUrl, supabasePublishableKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component; the proxy refreshes the session instead.
        }
      },
    },
  });
}

export type SessionUser = {
  id: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
  app_metadata?: Record<string, unknown>;
};

/**
 * The signed-in user from the verified session token. getClaims() checks the token's signature
 * locally (no round trip to Supabase Auth on every page), unlike getUser().
 */
export async function currentUser(supabase: Awaited<ReturnType<typeof createClient>>): Promise<SessionUser | null> {
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;
  return {
    id: claims.sub,
    email: typeof claims.email === "string" ? claims.email : undefined,
    user_metadata: claims.user_metadata as Record<string, unknown> | undefined,
    app_metadata: claims.app_metadata as Record<string, unknown> | undefined,
  };
}

/** The signed-in user, or a redirect to the login page. */
export async function requireUser() {
  const supabase = await createClient();
  const user = await currentUser(supabase);
  if (!user) redirect("/login");
  return { supabase, user };
}

/** Bypasses row-level security. Server-only, for shared caches. */
export function createServiceClient() {
  return createAdminClient(supabaseUrl, supabaseSecretKey()!, {
    auth: { persistSession: false },
  });
}
