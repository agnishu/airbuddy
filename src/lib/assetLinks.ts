// Digital Asset Links helpers for the Android app. See src/app/.well-known/assetlinks.json/route.ts.

export const ANDROID_PACKAGE = "in.co.airbuddy.app";

// SHA-256 of the upload key in the repository secret ANDROID_KEYSTORE_BASE64. It signs the .apk
// built by the Android app workflow, so test installs open full screen too.
const UPLOAD_KEY_FINGERPRINT =
  "8C:25:63:7A:89:4C:60:8E:33:2D:66:DA:08:81:2D:C4:84:A8:0F:CC:0A:14:8A:66:85:C4:5B:EF:25:90:4C:67";

// Google re-signs Play Store downloads with its own key. Copy that key's SHA-256 from Play Console
// → Test and release → App integrity → App signing into the ANDROID_CERT_FINGERPRINTS variable on
// Vercel (comma-separated if more than one) and redeploy.
export function fingerprints(extra: string | undefined): string[] {
  const all = [UPLOAD_KEY_FINGERPRINT, ...(extra ?? "").split(/[,\s]+/)]
    .map((f) => f.trim().toUpperCase())
    .filter((f) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(f));
  return [...new Set(all)];
}
