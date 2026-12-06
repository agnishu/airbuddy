"use server";

import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { isAdmin } from "@/lib/adminAccess";
import { createServiceClient, requireUser } from "@/lib/supabase/server";

export async function setFeedbackStatus(formData: FormData) {
  const { user } = await requireUser();
  if (!(await isAdmin(user))) notFound();
  const id = String(formData.get("id") ?? "");
  const status = formData.get("status") === "new" ? "new" : "done";
  await createServiceClient().from("feedback").update({ status }).eq("id", id);
  revalidatePath("/admin");
}

/**
 * Closes the review of every open report about one rider: either pause the account (it stays
 * hidden from matching) or restore it. Reviewed reports no longer count towards an automatic pause.
 */
export async function reviewReports(formData: FormData) {
  const { user } = await requireUser();
  if (!(await isAdmin(user))) notFound();
  const riderId = String(formData.get("rider") ?? "");
  const decision = formData.get("decision") === "pause" ? "pause" : "restore";
  if (!riderId) return;
  const db = createServiceClient();
  await db.from("profiles").update({ paused: decision === "pause" }).eq("id", riderId);
  await db
    .from("reports")
    .update({ status: "done", reviewed_at: new Date().toISOString(), outcome: decision === "pause" ? "paused" : "cleared" })
    .eq("reported_id", riderId)
    .eq("status", "new");
  revalidatePath("/admin");
}
