import assert from "node:assert/strict";
import { test } from "node:test";
import { shouldAnnounce } from "./announce.ts";

test("one announcement per 10 s, only for something new", () => {
  assert.equal(shouldAnnounce("f_2", "f_1", null, 0), true);
  assert.equal(shouldAnnounce("f_3", "f_2", 1000, 9000), false); // too soon
  assert.equal(shouldAnnounce("f_3", "f_2", 1000, 11_000), true);
  assert.equal(shouldAnnounce("f_3", "f_3", 1000, 60_000), false); // nothing new
  assert.equal(shouldAnnounce(null, "f_3", null, 0), false);
});
