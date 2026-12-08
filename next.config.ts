import type { NextConfig } from "next";
import { securityHeaders } from "./src/lib/securityHeaders";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.NEXT_PUBLIC_NISHSUPABASE_URL;

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [{ protocol: "https", hostname: "lh3.googleusercontent.com" }],
  },
  // The service worker must always be fresh so alert handling updates with each deploy.
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders(supabaseUrl, process.env.NODE_ENV === "development") },
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
