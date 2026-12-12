/** When the Terms and Privacy pages last changed in substance. Update with the pages. */
export const LEGAL_UPDATED = "12 December 2026";

/**
 * Who riders contact. NEXT_PUBLIC_SUPPORT_EMAIL is the address for help, privacy requests and
 * complaints; NEXT_PUBLIC_GRIEVANCE_OFFICER is the Grievance Officer's name, which India's IT Rules
 * 2021 require us to publish. Both are read when the site is built, so redeploy after changing them.
 */
export function contactDetails(env: Record<string, string | undefined> = process.env) {
  return {
    email: env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() || null,
    officer: env.NEXT_PUBLIC_GRIEVANCE_OFFICER?.trim() || null,
  };
}
