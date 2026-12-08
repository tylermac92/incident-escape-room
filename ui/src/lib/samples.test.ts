import assert from "node:assert/strict";
import { test } from "node:test";
import { backoffMs, mergeSamples } from "./samples.ts";

test("samples merge in time order without duplicates, keeping the newest", () => {
  const s = (t_ms: number, v = 0) => ({ t_ms, v });
  assert.deepEqual(mergeSamples([s(1), s(3)], [s(2), s(3, 9)]), [s(1), s(2), s(3, 9)]);
  assert.deepEqual(mergeSamples([s(1), s(2)], [s(3)], 2), [s(2), s(3)]);
});

test("backoff doubles to a cap", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(backoffMs), [500, 1000, 2000, 4000, 8000, 8000]);
});
