// Digital Asset Links: proves to Android that the Airbuddy Play Store app and this site have the
// same owner, so the app opens the site full screen with no browser bar (a Trusted Web Activity).
// https://developer.android.com/training/app-links/verify-android-applinks

import { ANDROID_PACKAGE, fingerprints } from "@/lib/assetLinks";

export function GET() {
  const body = [
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: ANDROID_PACKAGE,
        sha256_cert_fingerprints: fingerprints(process.env.ANDROID_CERT_FINGERPRINTS),
      },
    },
  ];
  return Response.json(body, {
    headers: { "Cache-Control": "public, max-age=3600" },
  });
}
