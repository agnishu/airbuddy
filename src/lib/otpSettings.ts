import "server-only";
import { logError } from "@/lib/errorLog";
import { DEFAULT_OTP_PROVIDER, parseOtpProvider, type OtpProvider } from "@/lib/otpProvider";
import { createServiceClient } from "@/lib/supabase/server";

/**
 * The SMS service the admin chose on the dashboard (stored in app_settings, so switching needs no redeploy).
 * Falls back to VerifyNow if nothing is saved or the table isn't there yet, so login keeps working.
 */
export async function currentOtpProvider(): Promise<OtpProvider> {
  const { data, error } = await createServiceClient().from("app_settings").select("value").eq("key", "otp_provider").maybeSingle();
  if (error) {
    await logError("[login] Couldn't read the SMS service setting, using VerifyNow:", error.message);
    return DEFAULT_OTP_PROVIDER;
  }
  return parseOtpProvider(data?.value) ?? DEFAULT_OTP_PROVIDER;
}

export async function saveOtpProvider(provider: OtpProvider): Promise<boolean> {
  const { error } = await createServiceClient()
    .from("app_settings")
    .upsert({ key: "otp_provider", value: provider, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) await logError("[admin] Couldn't save the SMS service setting:", error.message);
  return !error;
}
