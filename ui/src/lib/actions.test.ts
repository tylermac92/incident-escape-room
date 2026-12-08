import assert from "node:assert/strict";
import { test } from "node:test";
import { needsConfirm, readConfirmAll, requestId, writeConfirmAll } from "./actions.ts";

test("actions costing 3 or more always confirm", () => {
  assert.deepEqual([[1, false], [1, true], [3, false], [10, false]].map(([c, a]) => needsConfirm(c as number, a as boolean)),
                   [false, true, true, true]);
});

test("the setting survives missing or throwing storage", () => {
  const map = new Map<string, string>();
  const storage = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) } as Storage;
  assert.equal(readConfirmAll(() => storage), false);
  writeConfirmAll(true, () => storage);
  assert.equal(readConfirmAll(() => storage), true);
  const broken = () => { throw new Error("SecurityError"); };
  assert.equal(readConfirmAll(broken), false);
  assert.doesNotThrow(() => writeConfirmAll(true, broken));
  assert.equal(readConfirmAll(() => null), false);
});

test("request ids match the controller's pattern and differ", () => {
  const a = requestId();
  assert.match(a, /^[A-Za-z0-9_-]{1,64}$/);
  assert.notEqual(a, requestId());
});
