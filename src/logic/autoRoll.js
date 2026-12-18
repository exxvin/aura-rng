// Pure Auto-Roll rules. No DOM, no timers (the timer lives in main.js).
import { AUTO_ROLL } from '../data/config.js';

const pause = (reason) => ({ action: 'pause', reason });

// Time between auto rolls. All Roll Speed sources multiply, like Luck.
// Example: base 2000, gear x1.25, potion x1.5 -> 2000 / 1.875 = about 1067 ms.
export function getRollInterval(player, config = AUTO_ROLL) {
  let speed = 1;
  for (const multiplier of Object.values(player.speedMultipliers ?? {})) speed *= multiplier;
  if (!(speed > 0)) speed = 1; // NaN or 0 must never freeze or break the loop
  return Math.max(config.minIntervalMs, config.baseIntervalMs / speed);
}

// Makes any settings object safe: unknown tier ids fall back, and the trash
// tier is always BELOW the stop tier, so a valuable Aura can never be trashed.
export function normalizeSettings(raw, tiers, defaults = AUTO_ROLL.defaults) {
  const sorted = [...tiers].sort((a, b) => a.order - b.order);
  const find = (id) => sorted.find((t) => t.id === id);
  const s = { ...defaults, ...raw };

  const pauseTier = find(s.pauseAtTier) ?? sorted[sorted.length - 1];
  const below = sorted.filter((t) => t.order < pauseTier.order);

  let trashTier = sorted[0];
  if (below.length > 0) {
    const wanted = find(s.trashUpToTier);
    if (!wanted) trashTier = below[0];                         // unknown: safest (lowest)
    else if (wanted.order >= pauseTier.order) trashTier = below[below.length - 1]; // clamp
    else trashTier = wanted;
  }

  return {
    autoStore: Boolean(s.autoStore),
    pauseAtTier: pauseTier.id,
    autoTrash: Boolean(s.autoTrash) && below.length > 0,
    trashUpToTier: trashTier.id,
  };
}

// Checked BEFORE every roll (and when switching ON).
// Returns { ok } or { ok: false, reason }.
export function canRollNow(inventory, settings) {
  if (inventory.pending !== null) return { ok: false, reason: 'Pending Aura needs a decision' };
  // A full bag only matters if trash can't make room for the next Aura.
  if (inventory.items.length >= inventory.capacity && !settings.autoTrash) {
    return { ok: false, reason: 'Inventory full' };
  }
  return { ok: true };
}

// What to do with the pending Aura. Returns { action: 'store' | 'trash' | 'pause', reason }.
// 'pause' means: turn Auto-Roll OFF and leave the Aura pending.
// First match wins; the order below is the safety order.
export function decideAutoAction(tierId, inventory, settings, tiers) {
  const orderOf = (id) => tiers.find((t) => t.id === id)?.order;
  const tier = tiers.find((t) => t.id === tierId);
  if (!tier) return pause('Unknown tier');

  const pauseOrder = orderOf(settings.pauseAtTier);
  if (pauseOrder === undefined) return pause('Invalid settings');

  // 1. Valuable: never touch it.
  if (tier.order >= pauseOrder) return pause(`${tier.name} reached`);

  // 2. Trash rule (runs even when the bag is full).
  if (settings.autoTrash) {
    const trashOrder = orderOf(settings.trashUpToTier);
    if (trashOrder !== undefined && tier.order <= trashOrder) return { action: 'trash', reason: '' };
  }

  // 3. Otherwise it must be stored.
  if (!settings.autoStore) return pause('Auto-Store is off');
  if (inventory.items.length >= inventory.capacity) return pause('Inventory full');
  return { action: 'store', reason: '' };
}