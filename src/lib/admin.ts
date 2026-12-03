import { normalizeIndianMobile } from "./phone.ts";

type LoginUser = { email?: string; user_metadata?: Record<string, unknown> };

/**
 * Whether this account may open the admin dashboard. ADMIN_LOGINS lists the owner's
 * logins, comma-separated: 10-digit mobile numbers (phone login) and/or Google emails.
 */
export function isAdminLogin(user: LoginUser | null | undefined, adminLogins: string | undefined) {
  if (!user || !adminLogins) return false;
  const phone = typeof user.user_metadata?.phone === "string" ? normalizeIndianMobile(user.user_metadata.phone) : null;
  const email = user.email?.toLowerCase();
  return adminLogins
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .some((entry) => {
      const mobile = normalizeIndianMobile(entry);
      if (mobile) return mobile === phone;
      return entry.includes("@") && entry.toLowerCase() === email;
    });
}
