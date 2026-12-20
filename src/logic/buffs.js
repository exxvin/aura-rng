// Pure buff logic. No DOM, and no Date.now(): the caller passes `now` in,
// so tests can fake time.
//
// A buff is plain data:
//   timed:      { id, expiresAt }   (absolute time in ms)
//   single-use: { id, rollsLeft }
// `potionOf(id)` looks up a potion definition (comes from data).
import { MAX_TIMED_POTION_DURATION_MS } from '../data/potions.js';

const isSingleUse = (b) => b.rollsLeft !== undefined;

// A timed buff is active while now < expiresAt, so at exactly expiresAt it is gone.
export function pruneExpired(buffs, now) {
  return buffs.filter((b) => (isSingleUse(b) ? b.rollsLeft > 0 : b.expiresAt > now));
}

// Timed: drinking again adds duration to the remaining timer (no second copy).
// Single-use: refused while one is already active (drinking would waste it).
export function addBuff(buffs, potion, now, maxTimedDurationMs = MAX_TIMED_POTION_DURATION_MS) {
  const live = pruneExpired(buffs, now);
  if (potion.durationMs !== undefined) {
    const active = live.find((b) => b.id === potion.id);
    const others = live.filter((b) => b.id !== potion.id);
    const remaining = active ? active.expiresAt - now : 0;
    const expiresAt = Math.min(now + remaining + potion.durationMs, now + maxTimedDurationMs);
    return { ok: true, buffs: [...others, { id: potion.id, expiresAt }] };
  }
  if (live.some((b) => b.id === potion.id)) {
    return { ok: false, reason: 'already-active', buffs: live };
  }
  return { ok: true, buffs: [...live, { id: potion.id, rollsLeft: potion.charges }] };
}

// Drinks one potion from stock. Nothing changes unless everything succeeds.
export function drinkPotion(stock, buffs, potion, now, maxTimedDurationMs = MAX_TIMED_POTION_DURATION_MS) {
  const fail = (reason) => ({ ok: false, reason, stock, buffs });
  if ((stock[potion.id] ?? 0) < 1) return fail('no-potion');
  const added = addBuff(buffs, potion, now, maxTimedDurationMs);
  if (!added.ok) return fail(added.reason);
  const nextStock = { ...stock };
  nextStock[potion.id] -= 1;
  if (nextStock[potion.id] === 0) delete nextStock[potion.id];
  return { ok: true, stock: nextStock, buffs: added.buffs };
}

// Active buffs as named multipliers, e.g. { luck: { 'potion:x': 2 }, rollSpeed: {} }.
export function buffMultipliers(buffs, now, potionOf) {
  const out = { luck: {}, rollSpeed: {} };
  for (const b of pruneExpired(buffs, now)) {
    const potion = potionOf(b.id);
    if (!potion) continue; // unknown id (data changed): ignore it
    out[potion.effect][`potion:${b.id}`] = potion.multiplier;
  }
  return out;
}

// A COPY of the player with buff multipliers added. The real player is never changed,
// so nothing goes stale when a buff expires or a biome changes.
export function applyBuffsToPlayer(player, buffs, now, potionOf) {
  const m = buffMultipliers(buffs, now, potionOf);
  return {
    ...player,
    luckMultipliers: { ...player.luckMultipliers, ...m.luck },
    speedMultipliers: { ...player.speedMultipliers, ...m.rollSpeed },
  };
}

// After one successful roll action: every single-use buff loses ONE charge
// (never one per inner roll), and expired buffs are dropped.
export function consumeCharges(buffs, now) {
  return pruneExpired(buffs, now)
    .map((b) => (isSingleUse(b) ? { ...b, rollsLeft: b.rollsLeft - 1 } : b))
    .filter((b) => !isSingleUse(b) || b.rollsLeft > 0);
}