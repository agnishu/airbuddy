import assert from "node:assert/strict";
import { test } from "node:test";
import { adSourceFromParams, chromeIntentUrl, cleanTag, decodeAdSource, encodeAdSource, inAppBrowser, sourceLabel } from "./adSource.ts";

test("reads the Meta ad tags from a link", () => {
  const p = new URLSearchParams("utm_source=ig&utm_medium=paid_social&utm_campaign=blr_launch_dec26&utm_content=3am-poster");
  assert.deepEqual(adSourceFromParams(p), { source: "ig", medium: "paid_social", campaign: "blr_launch_dec26", content: "3am-poster" });
});

test("no utm_source means no ad", () => {
  assert.equal(adSourceFromParams(new URLSearchParams("utm_campaign=x")), null);
  assert.equal(adSourceFromParams(new URLSearchParams("utm_source=%20%20")), null);
});

test("tags are cleaned and cut short", () => {
  assert.equal(cleanTag(" <script>alert(1)</script> "), "scriptalert1script");
  assert.equal(cleanTag("a".repeat(200))?.length, 80);
  assert.equal(cleanTag("Diwali   offer"), "Diwali offer");
  // Meta left the placeholder unfilled: kept as text without the braces, never breaks anything.
  assert.equal(cleanTag("{{ad.name}}"), "ad.name");
});

test("the cookie round-trips, and junk in it is ignored", () => {
  const ad = { source: "fb", medium: "paid_social", campaign: "c", content: null };
  assert.deepEqual(decodeAdSource(encodeAdSource(ad)), ad);
  assert.equal(decodeAdSource("not json"), null);
  assert.equal(decodeAdSource(encodeURIComponent(JSON.stringify({ source: 5 }))), null);
  assert.equal(decodeAdSource(undefined), null);
});

test("friendly source names", () => {
  assert.equal(sourceLabel("ig"), "Instagram");
  assert.equal(sourceLabel("FB"), "Facebook");
  assert.equal(sourceLabel("newsletter"), "newsletter");
});

test("spots Instagram and Facebook in-app browsers", () => {
  const ig = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36 Instagram 360.0.0.0 Android";
  const fbIos = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/490.0]";
  const chrome = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
  assert.deepEqual(inAppBrowser(ig), { app: "Instagram", android: true });
  assert.deepEqual(inAppBrowser(fbIos), { app: "Facebook", android: false });
  assert.equal(inAppBrowser(chrome), null);
  assert.equal(inAppBrowser(undefined), null);
});

test("the Chrome link keeps the page and its tags", () => {
  const url = chromeIntentUrl("https://airbuddy.co.in/login?utm_source=ig");
  assert.ok(url.startsWith("intent://airbuddy.co.in/login?utm_source=ig#Intent;scheme=https;package=com.android.chrome;"));
  assert.ok(url.includes("S.browser_fallback_url=https%3A%2F%2Fairbuddy.co.in%2Flogin%3Futm_source%3Dig"));
});

test("visits and sign-ups are added up per ad", async () => {
  const { adStats } = await import("./adSource.ts");
  const a = { source: "ig", campaign: "blr", content: "3am" };
  const b = { source: "fb", campaign: "blr", content: "receipt" };
  const rows = adStats([a, a, a, b, b], [a, b, b]);
  assert.deepEqual(rows, [
    { ...b, visits: 2, signups: 2 },
    { ...a, visits: 3, signups: 1 },
  ]);
});
