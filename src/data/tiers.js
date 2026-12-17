// Rarity tiers. Add a tier = add one object here, then use its id in auras.js.
// order: lower = more common (used for sorting in the UI later).
export const TIERS = [
  { id: 'common',    name: 'Common',    color: '#9aa0a6', order: 1 },
  { id: 'uncommon',  name: 'Uncommon',  color: '#7fd8be', order: 2 },
  { id: 'rare',      name: 'Rare',      color: '#c58cff', order: 3 },
  { id: 'epic',      name: 'Epic',      color: '#ffe066', order: 4 },
  { id: 'legendary', name: 'Legendary', color: '#ff4d8d', order: 5 },
  { id: 'mythic',    name: 'Mythic',    color: '#00ffd5', order: 6 },
];