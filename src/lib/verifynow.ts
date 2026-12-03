import "server-only";
import { externalUrl } from "@/lib/externalUrl";
import { logError } from "@/lib/errorLog";

// Message Central VerifyNow: sends login codes by SMS from its own registered senders.
const API = "https://cpaas.messagecentral.com";
const COUNTRY = "91";
const CODE_LENGTH = 6;

export class VerifyNowError extends Error {}

// Message Central's errors only show up in the Vercel logs (never the password or the code).
async function logFailure(step: string, status: number, body: unknown) {
  const b = body as { responseCode?: unknown; message?: unknown; data?: { responseCode?: unknown; errorMessage?: unknown } } | null;
  await logError(`[verifynow] ${step} failed: HTTP ${status}`, {
    responseCode: b?.responseCode ?? b?.data?.responseCode,
    message: b?.message ?? b?.data?.errorMessage,
  });
}

// Tokens are reused for a while instead of fetching one for every SMS.
const TOKEN_MINUTES = 30;
let cached: { token: string; until: number } | null = null;

async function authToken() {
  if (cached && cached.until > Date.now()) return cached.token;
  const customerId = process.env.VERIFYNOW_CUSTOMER_ID;
  const password = process.env.VERIFYNOW_PASSWORD;
  if (!customerId || !password) throw new VerifyNowError("Phone login isn't set up yet.");
  const params = new URLSearchParams({
    customerId,
    key: Buffer.from(password).toString("base64"),
    scope: "NEW",
    country: COUNTRY,
  });
  const res = await fetch(externalUrl(`${API}/auth/v1/authentication/token?${params}`), { cache: "no-store" });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.token) {
    await logFailure("token", res.status, data);
    throw new VerifyNowError("Couldn't reach the SMS service. Try again in a minute.");
  }
  cached = { token: data.token as string, until: Date.now() + TOKEN_MINUTES * 60_000 };
  return cached.token;
}

/** Texts a code to the number and returns the id needed to check it. */
export async function sendCode(mobile: string) {
  const params = new URLSearchParams({
    customerId: process.env.VERIFYNOW_CUSTOMER_ID ?? "",
    countryCode: COUNTRY,
    mobileNumber: mobile,
    flowType: "SMS",
    otpLength: String(CODE_LENGTH),
  });
  const res = await fetch(externalUrl(`${API}/verification/v3/send?${params}`), {
    method: "POST",
    headers: { authToken: await authToken() },
    cache: "no-store",
  });
  const body = await res.json().catch(() => null);
  if (res.status === 401) cached = null;
  const verificationId = body?.data?.verificationId;
  if (body?.responseCode === 506 || body?.data?.responseCode === "506") {
    throw new VerifyNowError("A code was just sent. Wait a minute before asking for another.");
  }
  if (!res.ok || !verificationId) {
    await logFailure("send", res.status, body);
    throw new VerifyNowError("Couldn't send the code. Check the number and try again.");
  }
  return String(verificationId);
}

export type CheckResult = { ok: true; mobile: string } | { ok: false; message: string };

const FAILURES: Record<string, string> = {
  "702": "That code isn't right. Check the SMS and try again.",
  "705": "That code has expired. Ask for a new one.",
  "800": "Too many tries. Ask for a new code.",
  "703": "That code was already used. Ask for a new one.",
};

/** Checks a code. On success, returns the number VerifyNow says the code was sent to. */
export async function checkCode(verificationId: string, code: string): Promise<CheckResult> {
  const params = new URLSearchParams({
    customerId: process.env.VERIFYNOW_CUSTOMER_ID ?? "",
    verificationId,
    code,
    flowType: "SMS",
  });
  const res = await fetch(externalUrl(`${API}/verification/v3/validateOtp?${params}`), {
    headers: { authToken: await authToken() },
    cache: "no-store",
  });
  const body = await res.json().catch(() => null);
  const status = body?.data?.verificationStatus;
  if (res.ok && status === "VERIFICATION_COMPLETED" && body?.data?.mobileNumber) {
    return { ok: true, mobile: String(body.data.mobileNumber) };
  }
  if (res.status === 401) cached = null;
  const code_ = String(body?.data?.responseCode ?? body?.responseCode ?? "");
  if (!FAILURES[code_]) await logFailure("validate", res.status, body);
  return { ok: false, message: FAILURES[code_] ?? "Couldn't check the code. Try again." };
}
