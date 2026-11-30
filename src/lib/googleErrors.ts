/** Turns a Google Maps Platform error body into a short reason for logs and the screen. */
export function googleErrorReason(body: unknown): { reason: string; hint: string; message: string } {
  const error = (body as { error?: { status?: string; message?: string; details?: { reason?: string }[] } } | null)?.error;
  const reason = error?.details?.find((d) => d.reason)?.reason ?? error?.status ?? "UNKNOWN";
  const hints: Record<string, string> = {
    SERVICE_DISABLED: "Places API (New) isn't enabled in the key's Google Cloud project",
    API_KEY_SERVICE_BLOCKED: "the key's API restrictions don't include Places API (New)",
    API_KEY_HTTP_REFERRER_BLOCKED: "the key is restricted to websites; set Application restrictions to None",
    API_KEY_IP_ADDRESS_BLOCKED: "the key is restricted to IP addresses; set Application restrictions to None",
    API_KEY_INVALID: "the key isn't valid; check GOOGLE_MAPS_API_KEY in Vercel",
    BILLING_DISABLED: "billing isn't enabled on the key's Google Cloud project",
    PERMISSION_DENIED: "Google refused the key",
    RESOURCE_EXHAUSTED: "a daily quota was reached",
  };
  return { reason, hint: hints[reason] ?? "Google returned an error", message: error?.message ?? "" };
}
