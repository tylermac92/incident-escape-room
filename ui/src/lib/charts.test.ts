import assert from "node:assert/strict";
import { test } from "node:test";
import { nearest, paths, timeWindow, yTop } from "./charts.ts";

test("time windows", () => {
  assert.deepEqual(timeWindow("5m", 1_000_000, null), [700_000, 1_000_000]);
  assert.deepEqual(timeWindow("15m", 1_000_000, 900_000), [100_000, 1_000_000]);
  assert.deepEqual(timeWindow("alert", 1_000_000, 900_000), [900_000, 1_000_000]);
  assert.deepEqual(timeWindow("alert", 1_000_000, null), [100_000, 1_000_000]); // no alert yet: the default
});

test("the y axis reaches the nearest threshold above the data, not the far ones", () => {
  assert.equal(yTop([100, 120], [500, 1000]), 500 * 1.15);
  assert.equal(yTop([800], [500, 1000]), 1000 * 1.15);
  assert.equal(yTop([1200], [500, 1000]), 1200 * 1.15);
  assert.ok(yTop([], []) > 0);
});

test("missing values break the line", () => {
  const pts = [{ t: 0, v: 1 }, { t: 1, v: 2 }, { t: 2, v: null }, { t: 3, v: 4 }];
  assert.equal(paths(pts, (t) => t * 10, (v) => v), "M0.0 1.0L10.0 2.0M30.0 4.0");
});

test("nearest sample", () => {
  assert.deepEqual([0, 1400, 1600, 5000, -5].map((t) => nearest([0, 1000, 2000, 3000], t)), [0, 1, 2, 3, 0]);
});
