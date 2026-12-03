"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

/** Lets a rider who signed up with their number also log in with Google, to the same account. */
export function LinkGoogle() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function link() {
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const redirectTo = `${window.location.origin}/auth/callback?link=google&next=/profile`;
    const { error } = await supabase.auth.linkIdentity({ provider: "google", options: { redirectTo } });
    if (error) {
      setLoading(false);
      setError(
        /manual linking/i.test(error.message)
          ? "Linking Google isn't switched on yet. Please try again later."
          : "Couldn't open Google. Please try again.",
      );
    }
  }

  return (
    <div className="space-y-2">
      <button type="button" onClick={link} disabled={loading} className="btn-secondary w-full">
        {loading ? "Opening Google…" : "Link your Google account"}
      </button>
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    </div>
  );
}
