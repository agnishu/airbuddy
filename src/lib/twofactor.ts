import "server-only";
import { externalUrl } from "@/lib/externalUrl";
import { logError } from "@/lib/errorLog";

// 2Factor (2factor.in): sends login codes by SMS. Prepaid balance; codes are made and checked by 2Factor.
// Docs: https://documenter.getpostman.com/view/301893/TWDamFGh (Send SMS OTP > AUTOGEN, Verify OTP).
const API = "https://2factor.in/API/V1";

export class TwoFactorError extends Error {}

function apiKey() {
  const key = process.env.TWOFACTOR_API_KEY?.trim();
  if (!key) throw new TwoFactorError("Phone login isn't set up yet.");
  return encodeURIComponent(key);
}

// 2Factor answers {"Status":"Success"|"Error","Details":"..."}. Only Details goes to the logs: the key is
// part of the address, so the address is never logged.
async function logFailure(step: string, status: number, body: { Details?: unknown } | null) {
  await logError(`[twofactor] ${step} failed: HTTP ${status}`, { message: body?.Details });
}

async function call(path: string) {
  const res = await fetch(externalUrl(`${API}/${apiKey()}${path}`), { cache: "no-store" });
  const body = (await res.json().catch(() => null)) as { Status?: string; Details?: unknown } | null;
  return { res, body };
}

/** Texts a 6-digit code to the number and returns 2Factor's session id, needed to check it. */
export async function sendCode(mobile: string) {
  // Without a template name 2Factor uses its own approved OTP message. Set TWOFACTOR_OTP_TEMPLATE once
  // an Airbuddy template is approved in the 2Factor dashboard (SMS OTP > OTP Templates).
  const template = process.env.TWOFACTOR_OTP_TEMPLATE?.trim();
  const path = `/SMS/${encodeURIComponent(`+91${mobile}`)}/AUTOGEN${template ? `/${encodeURIComponent(template)}` : ""}`;
  let result;
  try {
    result = await call(path);
  } catch (e) {
    if (e instanceof TwoFactorError) throw e;
    await logError("[twofactor] send failed: couldn't reach 2Factor");
    throw new TwoFactorError("Couldn't reach the SMS service. Try again in a minute.");
  }
  const { res, body } = result;
  if (!res.ok || body?.Status !== "Success" || typeof body.Details !== "string" || !body.Details) {
    await logFailure("send", res.status, body);
    throw new TwoFactorError("Couldn't send the code. Check the number and try again.");
  }
  return body.Details;
}

export type CheckResult = { ok: true } | { ok: false; message: string };

const FAILURES: Record<string, string> = {
  "OTP Mismatch": "That code isn't right. Check the SMS and try again.",
  "OTP Expired": "That code has expired. Ask for a new one.",
};

/** Checks a code against the session it was sent in. The session id never leaves the server, so it proves the number. */
export async function checkCode(sessionId: string, code: string): Promise<CheckResult> {
  let result;
  try {
    result = await call(`/SMS/VERIFY/${encodeURIComponent(sessionId)}/${encodeURIComponent(code)}`);
  } catch (e) {
    if (!(e instanceof TwoFactorError)) await logError("[twofactor] verify failed: couldn't reach 2Factor");
    return { ok: false, message: "Couldn't check the code. Try again." };
  }
  const { res, body } = result;
  if (res.ok && body?.Status === "Success" && body.Details === "OTP Matched") return { ok: true };
  const known = FAILURES[String(body?.Details ?? "")];
  if (!known) await logFailure("verify", res.status, body);
  return { ok: false, message: known ?? "Couldn't check the code. Try again." };
}
