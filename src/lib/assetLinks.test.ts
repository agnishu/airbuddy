import { test } from "node:test";
import assert from "node:assert/strict";
import { fingerprints } from "./assetLinks.ts";

const UPLOAD = "8C:25:63:7A:89:4C:60:8E:33:2D:66:DA:08:81:2D:C4:84:A8:0F:CC:0A:14:8A:66:85:C4:5B:EF:25:90:4C:67";
const PLAY = "AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89";

test("always includes the upload key", () => {
  assert.deepEqual(fingerprints(undefined), [UPLOAD]);
  assert.deepEqual(fingerprints(""), [UPLOAD]);
});

test("adds the Play signing key from the env var, in any case and with spaces", () => {
  assert.deepEqual(fingerprints(` ${PLAY.toLowerCase()} , `), [UPLOAD, PLAY]);
});

test("ignores malformed values and duplicates", () => {
  assert.deepEqual(fingerprints(`nonsense,${UPLOAD},AB:CD`), [UPLOAD]);
});
