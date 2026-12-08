import assert from "node:assert/strict";
import { test } from "node:test";
import { describeSeries, trend } from "./summary.ts";

const T = { series: "{name}: now {now} {unit}, {low}–{high} over {minutes} min, {trend}.", none: "{name}: no data.",
            rising: "rising", falling: "falling", steady: "steady" };

test("trends compare the start and end of the window", () => {
  assert.equal(trend([3, 3, 3, 3, 3, 5, 7, 9, 10, 10]), "rising");
  assert.equal(trend([10, 10, 9, 8, 6, 4, 2, 1, 1, 1]), "falling");
  assert.equal(trend([30, 31, 29, 30, 32, 30, 29, 31, 30, 30]), "steady");
  assert.equal(trend([0, 0, 0, 0, 0, 0]), "steady");
});

test("a series reads as its latest value, range and trend", () => {
  assert.equal(describeSeries("ledger.db in use", "conns", [3, 3, 3, 3, 3, null, 7, 9, 10, 10], 4, T),
               "ledger.db in use: now 10 conns, 3–10 over 4 min, rising.");
  assert.equal(describeSeries("api p95", "ms", [null, null], 15, T), "api p95: no data.");
});
