import { validateAuras } from '../data/auras.js'; // reuse Milestone 1 checks
import { BONUS_ROLLS } from '../data/config.js';
import { EQUIPMENT } from '../data/equipment.js';
import { POTIONS, POTION_RECIPES } from '../data/potions.js';

// Returns a list of problem strings. Empty list = data is OK.
// `bonuses` and `equipment` default to the real data; tests can pass their own.
export function validateContent(auras, tiers, bonuses = BONUS_ROLLS, equipment = EQUIPMENT, potions = POTIONS, potionRecipes = POTION_RECIPES) {
  const errors = [...validateAuras(auras)];

  const tierIds = new Set();
  for (const t of tiers) {
    if (typeof t.id !== 'string' || !t.id) errors.push('Tier with missing id');
    if (tierIds.has(t.id)) errors.push(`Duplicate tier id: ${t.id}`);
    tierIds.add(t.id);
    if (!t.name) errors.push(`Tier ${t.id}: missing name`);
    if (!/^#[0-9a-f]{6}$/i.test(t.color ?? '')) errors.push(`Tier ${t.id}: bad color`);
  }

  for (const a of auras) {
    if (typeof a.id !== 'string' || !a.id) errors.push('Aura with missing id');
    if (!a.name) errors.push(`${a.id}: missing name`);
    if (!Number.isFinite(a.baseRarity)) errors.push(`${a.id}: baseRarity must be a finite number`);
    if (!tierIds.has(a.tier)) errors.push(`${a.id}: unknown tier "${a.tier}"`);
  }

  const bonusIds = new Set();
  for (const b of bonuses) {
    if (typeof b.id !== 'string' || !b.id) errors.push('Bonus roll with missing id');
    if (bonusIds.has(b.id)) errors.push(`Duplicate bonus id: ${b.id}`);
    bonusIds.add(b.id);
    if (!Number.isInteger(b.every) || b.every < 1) errors.push(`Bonus ${b.id}: every must be a whole number, 1 or more`);
    if (!Number.isFinite(b.multiplier) || b.multiplier <= 0) errors.push(`Bonus ${b.id}: multiplier must be a number above 0`);
  }

  // Every gear effect (luck, bonusBoost, rollSpeed...) is a multiplier: a number above 0.
  for (const item of equipment) {
    for (const [key, value] of Object.entries(item.effects ?? {})) {
      if (!Number.isFinite(value) || value <= 0) errors.push(`Gear ${item.id}: effect "${key}" must be a number above 0`);
    }
  }

  const potionIds = new Set();
  for (const p of potions) {
    if (typeof p.id !== 'string' || !p.id) errors.push('Potion with missing id');
    if (potionIds.has(p.id)) errors.push(`Potion ${p.id}: duplicate id`);
    potionIds.add(p.id);
    if (!p.name) errors.push(`Potion ${p.id}: missing name`);
    if (p.effect !== 'luck' && p.effect !== 'rollSpeed') errors.push(`Potion ${p.id}: effect must be "luck" or "rollSpeed"`);
    if (!Number.isFinite(p.multiplier) || p.multiplier <= 0) errors.push(`Potion ${p.id}: multiplier must be a number above 0`);
    const timed = p.durationMs !== undefined;
    const single = p.charges !== undefined;
    if (timed === single) {
      errors.push(`Potion ${p.id}: needs exactly one of durationMs or charges`);
    } else if (timed && (!Number.isFinite(p.durationMs) || p.durationMs <= 0)) {
      errors.push(`Potion ${p.id}: durationMs must be a number above 0`);
    } else if (single && (!Number.isInteger(p.charges) || p.charges < 1)) {
      errors.push(`Potion ${p.id}: charges must be a whole number, 1 or more`);
    }
    if (single && p.effect !== 'luck') errors.push(`Potion ${p.id}: single-use potions can only boost luck`);
  }

  const potionRecipeIds = new Set();
  for (const r of potionRecipes) {
    if (potionRecipeIds.has(r.id)) errors.push(`Potion recipe ${r.id}: duplicate id`);
    potionRecipeIds.add(r.id);
    if (!potionIds.has(r.result)) errors.push(`Potion recipe ${r.id}: unknown result "${r.result}"`);
    const seen = new Set();
    for (const { tier, count } of r.ingredients) {
      if (!tierIds.has(tier)) errors.push(`Potion recipe ${r.id}: unknown tier "${tier}"`);
      if (!Number.isInteger(count) || count < 1) errors.push(`Potion recipe ${r.id}: bad count for "${tier}"`);
      if (seen.has(tier)) errors.push(`Potion recipe ${r.id}: tier "${tier}" listed twice`);
      seen.add(tier);
    }
  }

  return errors;
}