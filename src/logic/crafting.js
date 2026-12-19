// Pure crafting logic. No DOM.
// `tierOf(auraKey)` returns the tier id of a stored Aura (comes from data).
import { addGear, hasGear } from './equipment.js';

// For each ingredient: how many you need vs. how many you have stored.
export function getIngredientStatus(inv, recipe, tierOf) {
  return recipe.ingredients.map(({ tier, count }) => ({
    tier,
    need: count,
    have: inv.items.filter((key) => tierOf(key) === tier).length,
  }));
}

// Removes materials, oldest stored first. Returns the new items array,
// or null if there aren't enough.
function consume(items, ingredients, tierOf) {
  const remaining = [...items];
  for (const { tier, count } of ingredients) {
    let left = count;
    for (let i = 0; i < remaining.length && left > 0; ) {
      if (tierOf(remaining[i]) === tier) {
        remaining.splice(i, 1);
        left--;
      } else {
        i++;
      }
    }
    if (left > 0) return null;
  }
  return remaining;
}

// Only STORED Auras are used. Your equipped and pending Aura are never consumed.
export function craft(inv, gear, recipe, tierOf) {
  const fail = (reason) => ({ ok: false, reason, inventory: inv, gear });
  if (hasGear(gear, recipe.result)) return fail('owned');
  const items = consume(inv.items, recipe.ingredients, tierOf);
  if (items === null) return fail('missing-materials');
  return {
    ok: true,
    inventory: { ...inv, items },
    gear: addGear(gear, recipe.result),
  };
}

// Checks the crafting data for mistakes. Returns a list of error strings.
export function validateCraftingData({ recipes, equipment, slots, tiers }) {
  const errors = [];
  const slotIds = new Set(slots.map((s) => s.id));
  const tierIds = new Set(tiers.map((t) => t.id));
  const equipIds = new Set();

  for (const e of equipment) {
    if (equipIds.has(e.id)) errors.push(`Duplicate equipment id: ${e.id}`);
    equipIds.add(e.id);
    if (!slotIds.has(e.slot)) errors.push(`${e.id}: unknown slot "${e.slot}"`);
    for (const [key, value] of Object.entries(e.effects ?? {})) {
      if (typeof value !== 'number' || !(value > 0)) {
        errors.push(`${e.id}: effect "${key}" must be a positive number`);
      }
    }
  }

  const recipeIds = new Set();
  for (const r of recipes) {
    if (recipeIds.has(r.id)) errors.push(`Duplicate recipe id: ${r.id}`);
    recipeIds.add(r.id);
    if (!equipIds.has(r.result)) errors.push(`${r.id}: unknown result "${r.result}"`);
    const seen = new Set();
    for (const { tier, count } of r.ingredients) {
      if (!tierIds.has(tier)) errors.push(`${r.id}: unknown tier "${tier}"`);
      if (!Number.isInteger(count) || count < 1) errors.push(`${r.id}: bad count for "${tier}"`);
      if (seen.has(tier)) errors.push(`${r.id}: tier "${tier}" listed twice`);
      seen.add(tier);
    }
  }
  return errors;
}

// Potions have no "owned" limit: crafting adds one to the stock.
// Same rules as gear: only STORED Auras are spent, oldest first, and nothing changes on failure.
export function craftPotion(inv, stock, recipe, tierOf) {
  const fail = (reason) => ({ ok: false, reason, inventory: inv, stock });
  const items = consume(inv.items, recipe.ingredients, tierOf);
  if (items === null) return fail('missing-materials');
  return {
    ok: true,
    inventory: { ...inv, items },
    stock: { ...stock, [recipe.result]: (stock[recipe.result] ?? 0) + 1 },
  };
}