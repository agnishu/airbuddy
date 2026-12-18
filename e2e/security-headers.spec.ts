import { expect, test } from "./helpers";

test("pages carry the security headers", async ({ request }) => {
  const res = await request.get("/");
  const h = res.headers();
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["content-security-policy"]).toContain("script-src 'self'");
  expect(h["strict-transport-security"]).toContain("max-age=63072000");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["permissions-policy"]).toContain("camera=(self)");
});

test("the health check answers ok for an uptime monitor", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
});

test("a full ride flow runs without the security policy blocking anything", async ({ rider }) => {
  // Logging in, the selfie upload and profile setup all run inside rider(); the fixture fails the test
  // if the policy blocked a script, a photo, a WebAssembly file or a Supabase connection on the way.
  const asha = await rider({ name: "Asha CSP", gender: "Woman" });
  await asha.page.goto("/trips/new");
  await expect(asha.page.getByRole("region", { name: "Find my flight" })).toBeVisible();
});
