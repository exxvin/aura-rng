import { validateAuras } from '../data/auras.js'; // reuse Milestone 1 checks

// Returns a list of problem strings. Empty list = data is OK.
export function validateContent(auras, tiers) {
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
  return errors;
}