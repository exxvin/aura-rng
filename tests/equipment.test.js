import test from "node:test";
import assert from "node:assert/strict";
import {
  createGear, addGear, hasGear, equipGear, unequipGear, getGearEffects,
} from "../src/logic/equipment.js";

const SLOT = { g1: "leftHand", g2: "leftHand", b1: "rightHand" };
const slotOf = (id) => SLOT[id];
const EFFECTS = { g1: { luck: 1.25 }, g2: { luck: 2 }, b1: { bonusBoost: 1.5, luck: 1.2 } };
const effectsOf = (id) => EFFECTS[id];
const fresh = () => createGear(["leftHand", "rightHand"]);
const ok = (r) => { assert.equal(r.ok, true, r.reason); return r.gear; };

test("createGear starts with empty slots", () => {
  assert.deepEqual(fresh(), { owned: [], slots: { leftHand: null, rightHand: null } });
});

test("addGear adds to owned without mutating", () => {
  const before = fresh();
  const after = addGear(before, "g1");
  assert.deepEqual(after.owned, ["g1"]);
  assert.deepEqual(before.owned, []);
});

test("hasGear finds owned and equipped items", () => {
  let gear = addGear(addGear(fresh(), "g1"), "b1");
  gear = ok(equipGear(gear, "g1", slotOf));
  assert.equal(hasGear(gear, "g1"), true);
  assert.equal(hasGear(gear, "b1"), true);
  assert.equal(hasGear(gear, "g2"), false);
});

test("equipGear moves the item into its slot", () => {
  const gear = ok(equipGear(addGear(fresh(), "g1"), "g1", slotOf));
  assert.equal(gear.slots.leftHand, "g1");
  assert.deepEqual(gear.owned, []);
});

test("equipGear swaps the old item back to owned", () => {
  let gear = addGear(addGear(fresh(), "g1"), "g2");
  gear = ok(equipGear(gear, "g1", slotOf));
  gear = ok(equipGear(gear, "g2", slotOf));
  assert.equal(gear.slots.leftHand, "g2");
  assert.deepEqual(gear.owned, ["g1"]);
});

test("equipGear fails when the item is not owned", () => {
  const r = equipGear(fresh(), "g1", slotOf);
  assert.equal(r.ok, false);
  assert.equal(r.reason, "not-owned");
});

test("equipGear fails for an unknown slot", () => {
  const r = equipGear(addGear(fresh(), "x"), "x", () => "foot");
  assert.equal(r.ok, false);
  assert.equal(r.reason, "bad-slot");
});

test("unequipGear returns the item to owned", () => {
  let gear = ok(equipGear(addGear(fresh(), "g1"), "g1", slotOf));
  gear = ok(unequipGear(gear, "leftHand"));
  assert.equal(gear.slots.leftHand, null);
  assert.deepEqual(gear.owned, ["g1"]);
});

test("unequipGear fails on an empty slot", () => {
  const r = unequipGear(fresh(), "leftHand");
  assert.equal(r.ok, false);
  assert.equal(r.reason, "empty-slot");
});

test("getGearEffects is empty with nothing equipped", () => {
  assert.deepEqual(getGearEffects(fresh(), effectsOf), {});
});

test("getGearEffects multiplies matching effects across slots", () => {
  let gear = addGear(addGear(fresh(), "g1"), "b1");
  gear = ok(equipGear(gear, "g1", slotOf));
  gear = ok(equipGear(gear, "b1", slotOf));
  const fx = getGearEffects(gear, effectsOf);
  assert.ok(Math.abs(fx.luck - 1.25 * 1.2) < 1e-9);
  assert.equal(fx.bonusBoost, 1.5);
});