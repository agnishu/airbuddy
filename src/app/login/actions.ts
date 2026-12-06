"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { normalizeIndianMobile, parseTestNumbers, phoneLoginEmail } from "@/lib/phone";
import { isProfileComplete, PROFILE_FIELDS } from "@/lib/profile";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { passesBotCheck } from "@/lib/turnstile";
import { sendCode as sendVerifyNowCode, VerifyNowError } from "@/lib/verifynow";
import { sendCode as sendTwoFactorCode, TwoFactorError } from "@/lib/twofactor";
import { storedVerificationId } from "@/lib/otpProvider";
import { currentOtpProvider } from "@/lib/otpSettings";
import { redeemPhoneCode } from "@/lib/phoneCode";
import { logError } from "@/lib/errorLog";

const MAX_SENDS_PER_NUMBER = 3; // per 15 minutes
const MAX_SENDS_PER_IP = 10; // per hour
// Caps SMS spend if someone gets past the other limits. Override with OTP_DAILY_LIMIT.
const DEFAULT_DAILY_LIMIT = 500;

async function clientIp() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
}

function minutesAgo(minutes: number) {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

export type SendResult = { error: string } | { requestId: string; mobile: string };

export async function sendLoginCode(formData: FormData): Promise<SendResult> {
  const mobile = normalizeIndianMobile(String(formData.get("phone") ?? ""));
  if (!mobile) return { error: "Enter a 10-digit Indian mobile number." };

  const ip = await clientIp();
  if (!(await passesBotCheck(String(formData.get("cf-turnstile-response") ?? "") || null, ip))) {
    return { error: "Please complete the check above and try again." };
  }

  const db = createServiceClient();
  const dailyLimit = Number(process.env.OTP_DAILY_LIMIT) || DEFAULT_DAILY_LIMIT;
  const [{ count: byNumber }, { count: byIp }, { count: today }] = await Promise.all([
    db.from("phone_verifications").select("id", { count: "exact", head: true }).eq("phone", mobile).gte("created_at", minutesAgo(15)),
    ip
      ? db.from("phone_verifications").select("id", { count: "exact", head: true }).eq("ip", ip).gte("created_at", minutesAgo(60))
      : Promise.resolve({ count: 0 }),
    db.from("phone_verifications").select("id", { count: "exact", head: true }).gte("created_at", minutesAgo(24 * 60)),
  ]);
  if ((today ?? 0) >= dailyLimit) {
    await logError(`[login] Daily SMS limit of ${dailyLimit} reached. Raise OTP_DAILY_LIMIT if this is real traffic.`);
    return { error: "Login by SMS is busy right now. Try again later, or continue with Google." };
  }
  if ((byNumber ?? 0) >= MAX_SENDS_PER_NUMBER || (byIp ?? 0) >= MAX_SENDS_PER_IP) {
    return { error: "Too many codes requested. Try again in 15 minutes." };
  }

  let verificationId: string;
  if (parseTestNumbers(process.env.OTP_TEST_NUMBERS).has(mobile)) {
    verificationId = "test";
  } else {
    // The SMS service the admin picked on the dashboard. The same limits and bot check apply to both.
    const provider = await currentOtpProvider();
    try {
      const id = provider === "twofactor" ? await sendTwoFactorCode(mobile) : await sendVerifyNowCode(mobile);
      verificationId = storedVerificationId(provider, id);
    } catch (e) {
      return { error: e instanceof VerifyNowError || e instanceof TwoFactorError ? e.message : "Couldn't send the code. Try again." };
    }
  }

  const { data, error } = await db
    .from("phone_verifications")
    .insert({ phone: mobile, verification_id: verificationId, ip })
    .select("id")
    .single();
  if (error || !data) {
    await logError("[login] Couldn't save the verification:", error?.message);
    return { error: "Couldn't send the code. Try again." };
  }
  return { requestId: data.id, mobile };
}

export async function verifyLoginCode(formData: FormData): Promise<{ error: string }> {
  const next = String(formData.get("next") ?? "/trips");
  const checked = await redeemPhoneCode(String(formData.get("requestId") ?? ""), String(formData.get("code") ?? ""));
  if ("error" in checked) return checked;
  const db = createServiceClient();

  // A number added on Profile (say, by someone who signed up with Google) logs in to that account.
  const { data: owner } = await db.from("phone_logins").select("user_id").eq("phone", checked.phone).maybeSingle();
  let email = phoneLoginEmail(checked.phone, process.env.PHONE_LOGIN_EMAIL_DOMAIN ?? "phone.airbuddy.app");
  if (owner) {
    const { data: existing } = await db.auth.admin.getUserById(owner.user_id);
    if (existing.user?.email) email = existing.user.email;
  }
  // Sign the rider in: Supabase creates the account on first login.
  const { data: link, error: linkError } = await db.auth.admin.generateLink({
    type: "magiclink",
    email,
    options: { data: { phone: `+91${checked.phone}` } },
  });
  if (linkError || !link.properties?.hashed_token) {
    await logError("[login] generateLink failed:", linkError?.message);
    return { error: "Couldn't log you in. Try again." };
  }
  // Remembers which account this number belongs to (new sign-ups, and phone accounts from before numbers were stored).
  if (!owner && link.user) {
    await db.from("phone_logins").upsert({ phone: checked.phone, user_id: link.user.id }, { onConflict: "phone", ignoreDuplicates: true });
  }

  const supabase = await createClient();
  const { error: sessionError } = await supabase.auth.verifyOtp({ type: "email", token_hash: link.properties.hashed_token });
  if (sessionError) {
    // Most often Supabase's "token verifications" rate limit (Authentication > Rate Limits): every login comes from the server's address.
    await logError("[login] verifyOtp failed:", sessionError.status, sessionError.message);
    return { error: "Couldn't log you in. Try again." };
  }

  const { data: profile } = await supabase.from("profiles").select(PROFILE_FIELDS).single();
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/trips";
  redirect(isProfileComplete(profile) ? safeNext : `/profile?next=${encodeURIComponent(safeNext)}`);
}
