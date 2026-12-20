// Potion definitions. Adding a potion is a data-only edit.
// Timed potions have `durationMs`; single-use potions have `charges` (one roll each).
// effect: 'luck' or 'rollSpeed'. Single-use potions can only be 'luck'.
export const MAX_TIMED_POTION_DURATION_MS = 60 * 60 * 1000;

export const POTIONS = [
  { id: 'lucky-draught', name: 'Lucky Draught', description: 'Luck x2 for 5 minutes.',
    effect: 'luck', multiplier: 2, durationMs: 5 * 60 * 1000 },
  { id: 'swift-tonic', name: 'Swift Tonic', description: 'Roll Speed x1.5 for 5 minutes.',
    effect: 'rollSpeed', multiplier: 1.5, durationMs: 5 * 60 * 1000 },
  { id: 'fortune-vial', name: 'Fortune Vial', description: 'Luck x5 on your next roll.',
    effect: 'luck', multiplier: 5, charges: 1 },
];

// Potion recipes. Ingredients are matched by tier, same as gear recipes.
export const POTION_RECIPES = [
  { id: 'lucky-draught', result: 'lucky-draught', ingredients: [{ tier: 'common', count: 6 }, { tier: 'uncommon', count: 2 }] },
  { id: 'swift-tonic',   result: 'swift-tonic',   ingredients: [{ tier: 'common', count: 4 }, { tier: 'uncommon', count: 3 }] },
  { id: 'fortune-vial',  result: 'fortune-vial',  ingredients: [{ tier: 'uncommon', count: 4 }, { tier: 'rare', count: 1 }] },
];