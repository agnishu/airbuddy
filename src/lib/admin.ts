import { normalizeIndianMobile } from "./phone.ts";

/**
 * What the admin check may trust about a login. `phone` must come from the server-only
 * phone_logins table (written only after an SMS code is verified), never from the login's
 * user_metadata: riders can change their own user_metadata from the browser.
 */
export type AdminIdentity = { email?: string | null; phone?: string | null };

/**
 * Whether this account may open the admin dashboard. ADMIN_LOGINS lists the owner's
 * logins, comma-separated: 10-digit mobile numbers (phone login) and/or Google emails.
 */
export function isAdminLogin(who: AdminIdentity | null | undefined, adminLogins: string | undefined) {
  if (!who || !adminLogins) return false;
  const phone = who.phone ? normalizeIndianMobile(who.phone) : null;
  const email = who.email?.toLowerCase();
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
