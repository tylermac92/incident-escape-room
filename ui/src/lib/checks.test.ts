import assert from "node:assert/strict";
import { test } from "node:test";
import { describeCheck } from "./checks.ts";

const T = { pct: "{value}% < {threshold}%", ms: "{value} ms < {threshold} ms", status: "{value} = {threshold}",
            share: "{value}% < {threshold}%", count: "{value} < {threshold}", backlog: "{depth} {slope}/s < {threshold}" };

test("each check kind reads in its own unit", () => {
  assert.equal(describeCheck({ id: "api_errors", value: 12.345, threshold: 1 }, T), "12.3% < 1%");
  assert.equal(describeCheck({ id: "ledger_latency", value: 2950, threshold: 300 }, T), "2950 ms < 300 ms");
  assert.equal(describeCheck({ id: "worker_status", value: "Crash-looping", threshold: "Up" }, T), "Crash-looping = Up");
  assert.equal(describeCheck({ id: "ledger_pool", value: 0.769, threshold: 0.8 }, T), "76.9% < 80%");
  assert.equal(describeCheck({ id: "ledger_requests", value: 300, threshold: 20 }, T), "300 < 20");
  assert.equal(describeCheck({ id: "jobs_backlog", value: { depth: 140, slope: 1.25 }, threshold: { depth: 100, slope: 0.5 } }, T),
               "140 +1.3/s < 100");
});
