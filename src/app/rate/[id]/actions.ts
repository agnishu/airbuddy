"use server";

import { redirect } from "next/navigation";
import { friendlyError } from "@/lib/friendlyError";
import { parseRating } from "@/lib/ratings";
import { requireUser } from "@/lib/supabase/server";

/** Saves the rider's rating of the other rider on a confirmed ride, then goes back to Your trips. */
export async function submitRating(requestId: string, form: FormData) {
  const { supabase } = await requireUser();
  const input = parseRating(form);
  if ("error" in input) redirect(`/rate/${requestId}?error=${encodeURIComponent(input.error)}`);
  const { error } = await supabase.rpc("submit_rating", {
    p_request_id: requestId,
    p_shared: input.shared,
    p_thumbs_up: input.thumbsUp,
    p_tags: input.tags,
    p_comment: input.comment,
  });
  if (error) redirect(`/rate/${requestId}?error=${encodeURIComponent(friendlyError(error.message))}`);
  redirect(`/trips?rated=${input.shared === "yes" ? "shared" : input.shared === "no_show" ? "no_show" : "not_shared"}`);
}
