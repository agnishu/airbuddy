import "server-only";
import { normalizeIndianMobile } from "@/lib/phone";
import { logError } from "@/lib/errorLog";
import { createServiceClient } from "@/lib/supabase/server";

/** Accounts of the admins whose mobile numbers are in ADMIN_LOGINS (Google-only admins get no alerts). */
export async function adminUserIds(adminLogins = process.env.ADMIN_LOGINS): Promise<string[]> {
  const phones = (adminLogins ?? "")
    .split(",")
    .map((s) => normalizeIndianMobile(s.trim()))
    .filter((p): p is string => Boolean(p));
  if (!phones.length) return [];
  const { data } = await createServiceClient().from("phone_logins").select("user_id").in("phone", phones);
  return (data ?? []).map((r) => r.user_id as string);
}

/** Queues an alert for every admin. Send it with deliverPending (usually in after()). */
export async function alertAdmins(title: string, body: string, url: string, tag: string) {
  const ids = await adminUserIds();
  if (!ids.length) return;
  const { error } = await createServiceClient()
    .from("notifications")
    .insert(ids.map((user_id) => ({ user_id, title: title.slice(0, 120), body: body.slice(0, 200), url, tag })));
  if (error) await logError("[admin] couldn't queue an admin alert:", error.message);
}
