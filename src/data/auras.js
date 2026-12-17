// All Aura definitions live here. Add a new Aura = add one object. No other file changes.
// baseRarity is the N in "1 in N". biomeModifiers is { biomeId: multiplier } (used in Milestone 6).
export const AURAS = [
  { id: 'dust',     name: 'Dust',      baseRarity: 2,          tier: 'common',    biomeModifiers: {},                 visual: { color: '#9aa0a6' }, description: 'Barely a glow.' },
  { id: 'ember',    name: 'Ember',     baseRarity: 5,          tier: 'common',    biomeModifiers: {},                 visual: { color: '#ff8a50' }, description: 'A tiny warm spark.' },
  { id: 'breeze',   name: 'Breeze',    baseRarity: 20,         tier: 'uncommon',  biomeModifiers: { windy: 3 },       visual: { color: '#7fd8be' }, description: 'Moves with the wind.' },
  { id: 'droplet',  name: 'Droplet',   baseRarity: 60,         tier: 'uncommon',  biomeModifiers: { rainy: 3 },       visual: { color: '#5ab0ff' }, description: 'Cool and calm.' },
  { id: 'prism',    name: 'Prism',     baseRarity: 500,        tier: 'rare',      biomeModifiers: {},                 visual: { color: '#c58cff' }, description: 'Splits light into colors.' },
  { id: 'stardust', name: 'Stardust',  baseRarity: 5000,       tier: 'epic',      biomeModifiers: { starfall: 5 },    visual: { color: '#ffe066' }, description: 'Fallen from the sky.' },
  { id: 'rift',     name: 'Rift',      baseRarity: 50000,      tier: 'legendary', biomeModifiers: { corruption: 4 },  visual: { color: '#ff4d8d' }, description: 'A tear in the world.' },
  { id: 'eclipse',  name: 'Eclipse',   baseRarity: 1000000,    tier: 'mythic',    biomeModifiers: {},                 visual: { color: '#f5f5f5' }, description: 'Light swallowed whole.' },
  { id: 'genesis',  name: 'Genesis',   baseRarity: 1000000000, tier: 'mythic',    biomeModifiers: {},                 visual: { color: '#00ffd5' }, description: 'The first aura.' },
];

// Cheap guard: catches typos in the table at startup instead of as weird bugs later.
export function validateAuras(list) {
  const ids = new Set();
  const errors = [];
  for (const a of list) {
    if (ids.has(a.id)) errors.push(`Duplicate id: ${a.id}`);
    ids.add(a.id);
    if (!(a.baseRarity >= 2)) errors.push(`${a.id}: baseRarity must be >= 2`);
    if (!/^#[0-9a-f]{6}$/i.test(a.visual?.color ?? '')) errors.push(`${a.id}: bad visual.color`);
  }
  return errors;
}
