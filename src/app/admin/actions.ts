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
