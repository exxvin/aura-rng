import { validateAuras } from '../data/auras.js'; // reuse Milestone 1 checks
import { BONUS_ROLLS } from '../data/config.js';
import { EQUIPMENT } from '../data/equipment.js';

// Returns a list of problem strings. Empty list = data is OK.
// `bonuses` and `equipment` default to the real data; tests can pass their own.
export function validateContent(auras, tiers, bonuses = BONUS_ROLLS, equipment = EQUIPMENT) {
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
  return errors;
}