import { validateAuras } from '../data/auras.js'; // reuse Milestone 1 checks
import { BONUS_ROLLS } from '../data/config.js';
import { EQUIPMENT } from '../data/equipment.js';
import { POTIONS, POTION_RECIPES } from '../data/potions.js';
import { BIOMES, BIOME_ROTATION } from '../data/biomes.js';

// Returns a list of problem strings. Empty list = data is OK.
// Every data table defaults to the real data; tests can pass their own.
export function validateContent(
  auras, tiers,
  bonuses = BONUS_ROLLS, equipment = EQUIPMENT,
  potions = POTIONS, potionRecipes = POTION_RECIPES,
  biomes = BIOMES, rotation = BIOME_ROTATION,
) {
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

  // Biomes
  const biomeIds = new Set();
  for (const b of biomes) {
    if (typeof b.id !== 'string' || !b.id) errors.push('Biome with missing id');
    if (biomeIds.has(b.id)) errors.push(`Biome ${b.id}: duplicate id`);
    biomeIds.add(b.id);
    if (!b.name) errors.push(`Biome ${b.id}: missing name`);
    if (!Number.isFinite(b.weight) || b.weight <= 0) errors.push(`Biome ${b.id}: weight must be a number above 0`);
    if (!Number.isFinite(b.luckMultiplier) || b.luckMultiplier <= 0) errors.push(`Biome ${b.id}: luckMultiplier must be a number above 0`);
  }

  const fallback = biomes.find((b) => b.id === rotation.fallbackId);
  if (!fallback) errors.push(`Biome rotation: fallback biome "${rotation.fallbackId}" does not exist`);
  else if (fallback.luckMultiplier !== 1) errors.push('Biome rotation: the fallback biome must have luckMultiplier 1');

  const { minDurationMs: lo, maxDurationMs: hi, stepMs: step } = rotation;
  if (![lo, hi, step].every((n) => Number.isFinite(n) && n > 0)) {
    errors.push('Biome rotation: min, max and step must be numbers above 0');
  } else if (lo > hi) {
    errors.push('Biome rotation: minDurationMs must not be above maxDurationMs');
  } else if ((hi - lo) % step !== 0) {
    errors.push('Biome rotation: (max - min) must be a whole number of steps');
  }

  // Exclusive Auras: valid biome ids, and a safe fallback in every biome's pool.
  for (const a of auras) {
    if (a.biomes === undefined) continue;
    if (!Array.isArray(a.biomes) || a.biomes.length === 0) {
      errors.push(`${a.id}: biomes must be a non-empty list of biome ids`);
    } else {
      for (const id of a.biomes) if (!biomeIds.has(id)) errors.push(`${a.id}: unknown biome "${id}"`);
    }
  }
  const everywhere = auras.filter((a) => a.biomes === undefined);
  if (everywhere.length === 0) {
    errors.push('Biomes: at least one Aura must roll in every biome (an Aura with no biomes field)');
  } else {
    // The commonest Aura in a pool takes all leftover probability, so an exclusive Aura
    // must never be the commonest one.
    const commonest = Math.min(...everywhere.map((a) => a.baseRarity));
    for (const a of auras) {
      if (a.biomes !== undefined && !(a.baseRarity > commonest)) {
        errors.push(`${a.id}: an exclusive Aura must be rarer than the most common everywhere-Aura (1 in ${commonest})`);
      }
    }
  }
  return errors;
}