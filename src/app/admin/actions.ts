"use server";

import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { isAdminLogin } from "@/lib/admin";
import { createServiceClient, requireUser } from "@/lib/supabase/server";

export async function setFeedbackStatus(formData: FormData) {
  const { user } = await requireUser();
  if (!isAdminLogin(user, process.env.ADMIN_LOGINS)) notFound();
  const id = String(formData.get("id") ?? "");
  const status = formData.get("status") === "new" ? "new" : "done";
  await createServiceClient().from("feedback").update({ status }).eq("id", id);
  revalidatePath("/admin");
}
