import assert from "node:assert/strict";
import { test } from "node:test";
import { contactDetails } from "./legal.ts";

test("reads the support email and grievance officer, ignoring blanks", () => {
  assert.deepEqual(contactDetails({ NEXT_PUBLIC_SUPPORT_EMAIL: " help@example.com ", NEXT_PUBLIC_GRIEVANCE_OFFICER: "Asha Rao" }), {
    email: "help@example.com",
    officer: "Asha Rao",
  });
  assert.deepEqual(contactDetails({ NEXT_PUBLIC_SUPPORT_EMAIL: "  ", NEXT_PUBLIC_GRIEVANCE_OFFICER: "" }), { email: null, officer: null });
});
