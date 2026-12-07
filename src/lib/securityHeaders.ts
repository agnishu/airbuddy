/**
 * Security headers sent with every page (wired up in next.config.ts).
 * Kept in one place so a test can check them, and so adding a new outside service is one edit here.
 */

type Header = { key: string; value: string };

/**
 * Where pages may load things from. Scripts may only come from this site and Cloudflare
 * Turnstile (the login check); the page can only talk to this site and Supabase.
 * 'unsafe-inline' scripts are still allowed because Next.js and the install-prompt snippet
 * use inline scripts; the rest of the policy still blocks scripts from other sites.
 */
export function contentSecurityPolicy(supabaseUrl: string | undefined, dev = false): string {
  const supabase = supabaseUrl ? new URL(supabaseUrl) : null;
  const realtime = supabase ? `${supabase.protocol === "https:" ? "wss" : "ws"}://${supabase.host}` : "";
  const secure = !dev && supabase?.protocol !== "http:";
  const directives = [
    "default-src 'self'",
    // wasm-unsafe-eval: the boarding pass barcode reader is WebAssembly. Dev mode needs eval for hot reload.
    `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""} https://challenges.cloudflare.com`,
    "style-src 'self' 'unsafe-inline'",
    // Rider photos come from Supabase storage or Google; selfies and scans are previewed from blob:/data:.
    `img-src 'self' data: blob: https:${supabase?.protocol === "http:" ? ` ${supabase.origin}` : ""}`,
    "font-src 'self' data:",
    `connect-src 'self' ${supabase ? `${supabase.origin} ${realtime}` : ""}`.trim(),
    "frame-src https://challenges.cloudflare.com",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    ...(secure ? ["upgrade-insecure-requests"] : []),
  ];
  return directives.join("; ");
}

export function securityHeaders(supabaseUrl: string | undefined, dev = false): Header[] {
  return [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(supabaseUrl, dev) },
    // Always use HTTPS for two years. No "preload": joining browsers' built-in list is hard to undo.
    { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    // No other site may show Airbuddy inside a frame (stops click-jacking).
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    // Camera for selfies and boarding passes, location for "use my location"; nothing else.
    { key: "Permissions-Policy", value: "camera=(self), geolocation=(self), microphone=(), payment=(), usb=(), browsing-topics=()" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ];
}
