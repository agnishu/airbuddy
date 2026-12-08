import assert from "node:assert/strict";
import { test } from "node:test";
import { contentSecurityPolicy, securityHeaders } from "./securityHeaders.ts";

const live = contentSecurityPolicy("https://abc.supabase.co");

test("pages may talk only to this site and Supabase, including live chat", () => {
  assert.match(live, /connect-src 'self' https:\/\/abc\.supabase\.co wss:\/\/abc\.supabase\.co(;|$)/);
});

test("scripts only from this site and the login check; no framing, no plugins", () => {
  assert.match(live, /script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https:\/\/challenges\.cloudflare\.com;/);
  assert.doesNotMatch(live, /'unsafe-eval'/);
  assert.match(live, /frame-ancestors 'none'/);
  assert.match(live, /object-src 'none'/);
  assert.match(live, /upgrade-insecure-requests/);
});

test("local test setup over plain http still works", () => {
  const local = contentSecurityPolicy("http://127.0.0.1:54321");
  assert.match(local, /connect-src 'self' http:\/\/127\.0\.0\.1:54321 ws:\/\/127\.0\.0\.1:54321/);
  assert.doesNotMatch(local, /upgrade-insecure-requests/);
  // Rider photos come from the local Supabase storage over plain http.
  assert.match(local, /img-src 'self' data: blob: https: http:\/\/127\.0\.0\.1:54321;/);
});

test("dev mode allows eval for hot reload", () => {
  assert.match(contentSecurityPolicy("https://abc.supabase.co", true), /'unsafe-eval'/);
});

test("camera and location stay allowed for this site", () => {
  const perms = securityHeaders("https://abc.supabase.co").find((h) => h.key === "Permissions-Policy")!.value;
  assert.match(perms, /camera=\(self\)/);
  assert.match(perms, /geolocation=\(self\)/);
});

test("no Supabase settings yet: the policy still builds", () => {
  assert.match(contentSecurityPolicy(undefined), /^default-src 'self'/);
});
