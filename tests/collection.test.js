import test from "node:test";
import assert from "node:assert/strict";
import { getCollection } from "../src/logic/collection.js";

const auras = [
  { id: "rare", baseRarity: 100 },
  { id: "common", baseRarity: 2 },
  { id: "mid", baseRarity: 20 },
];
const keyOf = (a) => a.id;

test("entries are sorted from most common to rarest", () => {
  const { entries } = getCollection(auras, {}, keyOf);
  assert.deepEqual(entries.map((e) => e.aura.id), ["common", "mid", "rare"]);
});

test("nothing discovered at the start", () => {
  const c = getCollection(auras, {}, keyOf);
  assert.equal(c.found, 0);
  assert.equal(c.total, 3);
  assert.ok(c.entries.every((e) => !e.discovered && e.timesRolled === 0));
});

test("discovered Auras are flagged with their roll count", () => {
  const c = getCollection(auras, { mid: 4, rare: 1 }, keyOf);
  assert.equal(c.found, 2);
  const mid = c.entries.find((e) => e.aura.id === "mid");
  assert.equal(mid.timesRolled, 4);
  assert.equal(mid.discovered, true);
});

test("does not modify the input array", () => {
  const copy = [...auras];
  getCollection(auras, {}, keyOf);
  assert.deepEqual(auras, copy);
});