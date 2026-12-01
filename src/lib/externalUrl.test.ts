import { test } from "node:test";
import assert from "node:assert/strict";
import { externalUrl } from "./externalUrl.ts";

test("real services by default", () => {
  assert.equal(externalUrl("https://cpaas.messagecentral.com/a?b=1", {}), "https://cpaas.messagecentral.com/a?b=1");
});

test("end-to-end tests point outside services at the local stand-in", () => {
  const env = { E2E_MOCK_URL: "http://127.0.0.1:4010/" };
  assert.equal(
    externalUrl(new URL("https://places.googleapis.com/v1/places:autocomplete?x=1"), env),
    "http://127.0.0.1:4010/places.googleapis.com/v1/places:autocomplete?x=1",
  );
});

test("never on Vercel, even if the variable is set by mistake", () => {
  assert.equal(externalUrl("https://aerodatabox.p.rapidapi.com/f", { E2E_MOCK_URL: "http://127.0.0.1:4010", VERCEL: "1" }), "https://aerodatabox.p.rapidapi.com/f");
});
