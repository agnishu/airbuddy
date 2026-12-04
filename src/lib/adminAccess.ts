import "server-only";
import { isAdminLogin } from "./admin";
import { createServiceClient, type SessionUser } from "./supabase/server";

/** The verified mobile number for this account, from the server-only phone_logins table. */
export async function verifiedPhone(userId: string) {
  const { data } = await createServiceClient().from("phone_logins").select("phone").eq("user_id", userId).maybeSingle();
  return (data?.phone as string | undefined) ?? null;
}

/** Whether the signed-in user may use the admin dashboard. Never trusts user_metadata. */
export async function isAdmin(user: SessionUser | null) {
  const adminLogins = process.env.ADMIN_LOGINS;
  if (!user || !adminLogins) return false;
  return isAdminLogin({ email: user.email, phone: await verifiedPhone(user.id) }, adminLogins);
}
