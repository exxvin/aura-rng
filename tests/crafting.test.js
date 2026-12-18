import test from "node:test";
import assert from "node:assert/strict";
import { getIngredientStatus, craft, validateCraftingData } from "../src/logic/crafting.js";
import { createGear, addGear } from "../src/logic/equipment.js";
import { createInventory } from "../src/logic/inventory.js";
import { TIERS } from "../src/data/tiers.js";
import { SLOTS, EQUIPMENT } from "../src/data/equipment.js";
import { RECIPES } from "../src/data/recipes.js";

const TIER = { a: "common", b: "common", c: "uncommon" };
const tierOf = (key) => TIER[key];
const recipe = { id: "r", result: "glove", ingredients: [{ tier: "common", count: 2 }] };
const invWith = (items) => ({ ...createInventory(20), items });
const gear = () => createGear(["leftHand"]);

test("getIngredientStatus counts needed vs owned", () => {
  const s = getIngredientStatus(invWith(["a", "c", "b"]), recipe, tierOf);
  assert.deepEqual(s, [{ tier: "common", need: 2, have: 2 }]);
});

test("craft consumes materials and adds the gear", () => {
  const r = craft(invWith(["a", "b"]), gear(), recipe, tierOf);
  assert.equal(r.ok, true);
  assert.deepEqual(r.inventory.items, []);
  assert.deepEqual(r.gear.owned, ["glove"]);
});

test("craft uses the oldest matching items and keeps other tiers", () => {
  const r = craft(invWith(["a", "c", "b", "a"]), gear(), recipe, tierOf);
  assert.equal(r.ok, true);
  assert.deepEqual(r.inventory.items, ["c", "a"]);
});

test("craft fails without enough materials and changes nothing", () => {
  const inv = invWith(["a", "c"]);
  const r = craft(inv, gear(), recipe, tierOf);
  assert.equal(r.ok, false);
  assert.equal(r.reason, "missing-materials");
  assert.deepEqual(r.inventory.items, ["a", "c"]);
});

test("craft fails when the item is already owned", () => {
  const r = craft(invWith(["a", "b"]), addGear(gear(), "glove"), recipe, tierOf);
  assert.equal(r.ok, false);
  assert.equal(r.reason, "owned");
});

test("the real game data passes validation", () => {
  const errors = validateCraftingData({ recipes: RECIPES, equipment: EQUIPMENT, slots: SLOTS, tiers: TIERS });
  assert.deepEqual(errors, []);
});

const slots = [{ id: "leftHand" }];
const tiers = [{ id: "common" }];
const equipment = [{ id: "glove", slot: "leftHand", effects: { luck: 1.2 } }];
const check = (recipes) => validateCraftingData({ recipes, equipment, slots, tiers });
const withIngredients = (ingredients) => [{ id: "r", result: "glove", ingredients }];

test("validator catches an unknown tier", () => {
  const e = check(withIngredients([{ tier: "epic", count: 1 }]));
  assert.equal(e.length, 1);
  assert.match(e[0], /unknown tier/);
});

test("validator catches an unknown result item", () => {
  const e = check([{ id: "r", result: "nope", ingredients: [{ tier: "common", count: 1 }] }]);
  assert.equal(e.length, 1);
  assert.match(e[0], /unknown result/);
});

test("validator catches a tier listed twice in one recipe", () => {
  const e = check(withIngredients([{ tier: "common", count: 1 }, { tier: "common", count: 2 }]));
  assert.equal(e.length, 1);
  assert.match(e[0], /listed twice/);
});

test("validator catches a bad ingredient count", () => {
  const e = check(withIngredients([{ tier: "common", count: 0 }]));
  assert.equal(e.length, 1);
  assert.match(e[0], /bad count/);
});