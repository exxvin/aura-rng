import test from "node:test";
import assert from "node:assert/strict";
import {
  createInventory, receiveAura, storePending, trashPending,
  equipPending, equipFromInventory, trashFromInventory,
} from "../src/logic/inventory.js";

const ok = (r) => { assert.equal(r.ok, true, r.reason); return r.inventory; };
const got = (inv, id) => ok(receiveAura(inv, id));

test("receiveAura sets pending and counts discovery", () => {
  const inv = got(createInventory(), "gold");
  assert.equal(inv.pending, "gold");
  assert.equal(inv.discovered.gold, 1);
});

test("receiveAura refuses while one is pending", () => {
  const inv = got(createInventory(), "gold");
  const r = receiveAura(inv, "ruby");
  assert.equal(r.ok, false);
  assert.equal(r.reason, "pending");
});

test("storePending moves the Aura into items", () => {
  const inv = ok(storePending(got(createInventory(), "gold")));
  assert.deepEqual(inv.items, ["gold"]);
  assert.equal(inv.pending, null);
});

test("storePending fails when full and keeps pending", () => {
  const full = ok(storePending(got(createInventory(1), "a")));
  const r = storePending(got(full, "b"));
  assert.equal(r.ok, false);
  assert.equal(r.reason, "full");
  assert.equal(r.inventory.pending, "b");
});

test("trashPending clears pending but keeps discovery", () => {
  const inv = ok(trashPending(got(createInventory(), "gold")));
  assert.equal(inv.pending, null);
  assert.equal(inv.discovered.gold, 1);
});

test("equipPending with nothing equipped", () => {
  const inv = ok(equipPending(got(createInventory(), "a")));
  assert.equal(inv.equipped, "a");
  assert.deepEqual(inv.items, []);
});

test("equipPending sends the old equipped Aura to items", () => {
  let inv = ok(equipPending(got(createInventory(5), "a")));
  inv = ok(equipPending(got(inv, "b")));
  assert.equal(inv.equipped, "b");
  assert.deepEqual(inv.items, ["a"]);
});

test("equipPending fails when the old Aura has nowhere to go", () => {
  let inv = ok(storePending(got(createInventory(1), "a"))); // storage full
  inv = ok(equipPending(got(inv, "b")));                    // hand was empty: ok
  const r = equipPending(got(inv, "c"));                    // hand taken, storage full
  assert.equal(r.ok, false);
  assert.equal(r.reason, "full");
});

test("equipFromInventory swaps with the equipped Aura", () => {
  let inv = ok(storePending(got(createInventory(5), "a")));
  inv = ok(storePending(got(inv, "b")));
  inv = ok(equipPending(got(inv, "c")));
  inv = ok(equipFromInventory(inv, 0));
  assert.equal(inv.equipped, "a");
  assert.deepEqual(inv.items, ["b", "c"]);
});

test("trashFromInventory removes by index", () => {
  let inv = ok(storePending(got(createInventory(5), "a")));
  inv = ok(storePending(got(inv, "b")));
  inv = ok(trashFromInventory(inv, 0));
  assert.deepEqual(inv.items, ["b"]);
});

test("bad indexes fail", () => {
  const inv = createInventory();
  assert.equal(equipFromInventory(inv, 0).ok, false);
  assert.equal(trashFromInventory(inv, -1).ok, false);
});

test("actions do not mutate the input inventory", () => {
  const before = createInventory();
  receiveAura(before, "gold");
  assert.equal(before.pending, null);
  assert.deepEqual(before.discovered, {});
});