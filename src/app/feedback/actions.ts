"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { logError } from "@/lib/errorLog";
import { cleanFeedback } from "@/lib/feedback";
import { createServiceClient, requireUser } from "@/lib/supabase/server";

export async function sendFeedback(formData: FormData) {
  const { supabase, user } = await requireUser();
  const input = cleanFeedback({
    kind: formData.get("kind"),
    message: formData.get("message"),
    page: formData.get("page"),
    device: (await headers()).get("user-agent"),
  });
  if ("error" in input) redirect(`/feedback?error=${input.error}`);

  const { error } = await supabase.from("feedback").insert({ user_id: user.id, ...input });
  if (error) {
    if (error.message.includes("too many")) redirect("/feedback?error=limit");
    await logError("[feedback] couldn't save:", error.message);
    redirect("/feedback?error=save");
  }
  redirect("/feedback?sent=1");
}

/**
 * A crash in the rider's browser (the "Something went wrong" screen). Saved for the admin
 * dashboard, at most 100 an hour across everyone so a broken page can't flood the log.
 */
export async function reportCrash(details: { message: string; digest?: string; path: string }) {
  const db = createServiceClient();
  const { count } = await db
    .from("app_errors")
    .select("id", { count: "exact", head: true })
    .eq("source", "browser")
    .gte("created_at", new Date(Date.now() - 3_600_000).toISOString());
  if ((count ?? 0) >= 100) return;
  const path = String(details.path ?? "").split("?")[0].slice(0, 200);
  const digest = details.digest ? ` (digest ${String(details.digest).slice(0, 40)})` : "";
  await logError(`[browser] ${path}: ${String(details.message ?? "").slice(0, 500)}${digest}`);
}
