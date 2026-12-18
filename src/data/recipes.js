// Crafting recipes. Ingredients are matched by TIER id (see tiers.js),
// so any Aura of that tier can be used as a material.
export const RECIPES = [
  { id: 'dusty-glove',  result: 'dusty-glove',  ingredients: [{ tier: 'common', count: 5 }] },
  { id: 'ember-band',   result: 'ember-band',   ingredients: [{ tier: 'common', count: 8 }] },
  { id: 'breeze-glove', result: 'breeze-glove', ingredients: [{ tier: 'uncommon', count: 3 }, { tier: 'common', count: 5 }] },
  { id: 'gale-band',    result: 'gale-band',    ingredients: [{ tier: 'uncommon', count: 5 }] },
];