import "server-only";
import { normalizeIndianMobile, parseTestNumbers } from "@/lib/phone";
import { createServiceClient } from "@/lib/supabase/server";
import { readVerificationId } from "@/lib/otpProvider";
import { checkCode as checkTwoFactorCode } from "@/lib/twofactor";
import { checkCode as checkVerifyNowCode } from "@/lib/verifynow";

const CODE_VALID_MINUTES = 10;
const MAX_ATTEMPTS = 5;

/**
 * Checks an SMS code sent by sendLoginCode and uses it up, so each code works once.
 * Returns the 10-digit number it proves, or a message for the rider.
 */
export async function redeemPhoneCode(requestId: string, rawCode: string): Promise<{ phone: string } | { error: string }> {
  const code = rawCode.replace(/\s/g, "");
  if (!/^\d{4,8}$/.test(code)) return { error: "Enter the 6-digit code from the SMS." };

  const db = createServiceClient();
  const { data: row } = await db
    .from("phone_verifications")
    .select("id, phone, verification_id, attempts, verified_at, created_at")
    .eq("id", requestId)
    .maybeSingle();
  if (!row || row.verified_at || new Date(row.created_at).getTime() < Date.now() - CODE_VALID_MINUTES * 60_000) {
    return { error: "That code has expired. Ask for a new one." };
  }
  if (row.attempts >= MAX_ATTEMPTS) return { error: "Too many tries. Ask for a new code." };
  // Counts the try only if no other try landed at the same moment, so parallel guesses can't beat the limit.
  const { data: counted } = await db
    .from("phone_verifications")
    .update({ attempts: row.attempts + 1 })
    .eq("id", row.id)
    .eq("attempts", row.attempts)
    .is("verified_at", null)
    .select("id");
  if (!counted?.length) return { error: "Couldn't check the code. Try again." };

  const testCode = parseTestNumbers(process.env.OTP_TEST_NUMBERS).get(row.phone);
  if (row.verification_id === "test") {
    if (!testCode || code !== testCode) return { error: "That code isn't right. Check the SMS and try again." };
  } else {
    // Checked by the service that sent it, even if the admin has switched services since.
    const sent = readVerificationId(row.verification_id);
    if (sent.provider === "twofactor") {
      // 2Factor's session id was made for this row's number and never left the server.
      const result = await checkTwoFactorCode(sent.id, code);
      if (!result.ok) return { error: result.message };
    } else {
      const result = await checkVerifyNowCode(sent.id, code);
      if (!result.ok) return { error: result.message };
      // The code must have been sent to the number this check is for.
      if (normalizeIndianMobile(result.mobile) !== row.phone) return { error: "That code isn't right. Check the SMS and try again." };
    }
  }
  const { data: used } = await db
    .from("phone_verifications")
    .update({ verified_at: new Date().toISOString() })
    .eq("id", row.id)
    .is("verified_at", null)
    .select("id");
  if (!used?.length) return { error: "That code was already used. Ask for a new one." };
  return { phone: row.phone };
}
