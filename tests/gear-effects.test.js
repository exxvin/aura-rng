import test from "node:test";
import assert from "node:assert/strict";
import { applyGearEffects } from "../src/logic/playerStats.js";
import { createPlayer } from "../src/logic/roll.js";
import { getTotalLuck } from "../src/logic/luck.js";

test("gear luck multiplies total luck", () => {
  const p = createPlayer();
  applyGearEffects(p, { luck: 1.25 });
  assert.equal(getTotalLuck(p, 5), 1.25); // roll 5: no bonus
});

test("removing gear clears its luck but keeps other multipliers", () => {
  const p = createPlayer();
  p.luckMultipliers.potion = 2;
  applyGearEffects(p, { luck: 1.5 });
  assert.equal(getTotalLuck(p, 5), 3);
  applyGearEffects(p, {});
  assert.equal("gear" in p.luckMultipliers, false);
  assert.equal(getTotalLuck(p, 5), 2);
});

test("bonusBoost strengthens bonus rolls", () => {
  const p = createPlayer();
  applyGearEffects(p, { bonusBoost: 1.5 });
  assert.equal(getTotalLuck(p, 11), 3); // Gold x2 * 1.5
});

test("bonusBoost does nothing on a non-bonus roll", () => {
  const p = createPlayer();
  applyGearEffects(p, { bonusBoost: 2 });
  assert.equal(getTotalLuck(p, 5), 1);
});