import assert from "node:assert/strict";
import { test } from "node:test";
import { avatarPath, isProfileComplete, maskPhone } from "./profile.ts";

test("profile is complete with name, gender and accepted terms, with or without a photo", () => {
  const full = { full_name: "Asha Rao", gender: "female", photo_url: "https://x/y.jpg", terms_accepted_at: "2026-11-29T00:00:00Z" };
  assert.equal(isProfileComplete(full), true);
  assert.equal(isProfileComplete({ ...full, terms_accepted_at: null }), false);
  assert.equal(isProfileComplete({ ...full, full_name: "  " }), false);
  assert.equal(isProfileComplete({ ...full, photo_url: null }), true);
  assert.equal(isProfileComplete({ ...full, gender: null }), false);
  assert.equal(isProfileComplete(null), false);
});

test("phone numbers are masked", () => {
  assert.equal(maskPhone("+919876543210"), "+91 98xxx xx210");
  assert.equal(maskPhone("9876543210"), "+91 98xxx xx210");
});

test("only the rider's own uploaded photos map to a storage path", () => {
  const id = "00000000-0000-0000-0000-00000000000a";
  assert.equal(avatarPath(`https://p.supabase.co/storage/v1/object/public/avatars/${id}/1.jpg`, id), `${id}/1.jpg`);
  assert.equal(avatarPath(`https://p.supabase.co/storage/v1/object/public/avatars/other/1.jpg`, id), null);
  assert.equal(avatarPath("https://lh3.googleusercontent.com/a/x", id), null);
  assert.equal(avatarPath(null, id), null);
});
