import "server-only";
import { externalUrl } from "@/lib/externalUrl";
import { logError } from "@/lib/errorLog";
import { readIdDetails, readLink, readStatus, shapeOf, type LinkStatus } from "@/lib/idCheck";

// Message Central eKYC Now: DigiLocker Aadhaar. The rider consents on DigiLocker's own page;
// we only ever see the name, gender and other details the server reads once and throws away.
const API = "https://ekyc.messagecentral.com/ekycbusiness/api/v1/aadhaar";

export class EkycError extends Error {}

export function ekycConfigured(env: Record<string, string | undefined> = process.env) {
  return Boolean(env.EKYC_CUSTOMER_ID?.trim() && env.EKYC_API_KEY?.trim());
}

// Their docs say inputs go in headers unless marked as body fields, without saying which for
// DigiLocker, so each input is sent as a header, in the query (GET) and in the body (POST).
function headers(extra: Record<string, string>) {
  const key = (process.env.EKYC_API_KEY ?? "").trim();
  return {
    api_key: /^bearer /i.test(key) ? key : `Bearer ${key}`,
    customer_id: (process.env.EKYC_CUSTOMER_ID ?? "").trim(),
    accept: "application/json",
    ...extra,
  };
}

async function call(step: string, path: string, inputs: Record<string, string>, method: "GET" | "POST") {
  if (!ekycConfigured()) throw new EkycError("ID checks aren't set up yet.");
  const url = new URL(`${API}/${path}`);
  if (method === "GET") for (const [k, v] of Object.entries(inputs)) url.searchParams.set(k, v);
  let res: Response;
  try {
    res = await fetch(externalUrl(url), {
      method,
      headers: headers(method === "POST" ? { ...inputs, "content-type": "application/json" } : inputs),
      body: method === "POST" ? JSON.stringify(inputs) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch (e) {
    await logError(`[ekyc] ${step} failed:`, e instanceof Error ? e.message : String(e));
    throw new EkycError("Couldn't reach the ID check service. Try again in a minute.");
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    // Never the answer's values: they can hold ID details.
    const b = body as { message?: unknown; api_status?: unknown; error?: unknown } | null;
    await logError(`[ekyc] ${step} failed: HTTP ${res.status}`, { api_status: b?.api_status, message: b?.message ?? b?.error });
    throw new EkycError(res.status === 401 || res.status === 403 ? "The ID check service refused our key." : "The ID check service had a problem. Try again later.");
  }
  return body;
}

/** A DigiLocker consent link for one rider, and its reference. */
export async function createDigilockerLink(redirectUrl: string) {
  const body = await call(
    "digilocker-url",
    "digilocker-url",
    {
      purpose: "To verify your ID for Airbuddy ride sharing",
      company_name: "Airbuddy",
      redirection_url: redirectUrl,
      user_flow: "signup",
      document_requested: "AADHAAR",
    },
    "POST",
  );
  const link = readLink(body);
  if (!link) {
    await logError("[ekyc] digilocker-url answer not understood:", JSON.stringify(shapeOf(body)));
    throw new EkycError("The ID check service had a problem. Try again later.");
  }
  return link;
}

/** Whether the rider has finished on DigiLocker. */
export async function digilockerStatus(reference: string): Promise<LinkStatus> {
  const body = await call("url-status", "url-status", { reference_id: reference }, "GET");
  const status = readStatus(body);
  if (!status) {
    await logError("[ekyc] url-status answer not understood:", JSON.stringify(shapeOf(body)));
    throw new EkycError("The ID check service had a problem. Try again later.");
  }
  return status;
}

/** Name and gender from the rider's Aadhaar. Nothing else is kept. */
export async function digilockerDetails(reference: string) {
  const body = await call("get-document", "get-document", { reference_id: reference, document_type: "AADHAAR" }, "GET");
  const details = readIdDetails(body);
  if (!details) {
    await logError("[ekyc] get-document answer not understood:", JSON.stringify(shapeOf(body)));
    throw new EkycError("We couldn't read the name and gender from your ID.");
  }
  return details;
}
