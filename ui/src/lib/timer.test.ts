import assert from "node:assert/strict";
import { test } from "node:test";
import { clock, crossed } from "./timer.ts";

test("clock text", () => {
  assert.deepEqual([720, 61, 60, 9.2, 0, -3].map(clock), ["12:00", "1:01", "1:00", "0:10", "0:00", "0:00"]);
});

test("each announcement fires once, when the countdown passes it", () => {
  assert.equal(crossed(301, 300), 300);
  assert.equal(crossed(300, 299), null);
  assert.equal(crossed(62, 58), 60);
  assert.equal(crossed(16, 15), 15);
  assert.equal(crossed(null, 15), null);
  assert.equal(crossed(400, 500), null); // a restart, not a crossing
});
