/** The SMS services that can send login codes. The admin picks one on the dashboard. */
export type OtpProvider = "verifynow" | "twofactor";

export const OTP_PROVIDERS: Record<OtpProvider, { name: string; settings: string[] }> = {
  verifynow: { name: "Message Central VerifyNow", settings: ["VERIFYNOW_CUSTOMER_ID", "VERIFYNOW_PASSWORD"] },
  twofactor: { name: "2Factor", settings: ["TWOFACTOR_API_KEY"] },
};

/** Used when nothing is saved yet (or the setting can't be read): the service the app started with. */
export const DEFAULT_OTP_PROVIDER: OtpProvider = "verifynow";

export function parseOtpProvider(value: unknown): OtpProvider | null {
  return value === "verifynow" || value === "twofactor" ? value : null;
}

/** Whether the Vercel settings that service needs are all filled in. */
export function isProviderConfigured(provider: OtpProvider, env: Record<string, string | undefined>) {
  return OTP_PROVIDERS[provider].settings.every((name) => Boolean(env[name]?.trim()));
}

// 2Factor's session ids are stored with this prefix, so a code is always checked with the service
// that sent it, even if the admin switches services in between. VerifyNow's ids are plain numbers.
const TWOFACTOR_PREFIX = "2factor:";

export function storedVerificationId(provider: OtpProvider, id: string) {
  return provider === "twofactor" ? `${TWOFACTOR_PREFIX}${id}` : id;
}

export function readVerificationId(stored: string): { provider: OtpProvider; id: string } {
  return stored.startsWith(TWOFACTOR_PREFIX)
    ? { provider: "twofactor", id: stored.slice(TWOFACTOR_PREFIX.length) }
    : { provider: "verifynow", id: stored };
}
