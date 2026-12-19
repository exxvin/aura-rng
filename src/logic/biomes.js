// Pure biome logic. No DOM, no Date.now(): the caller passes `now` and `random` in.
//
// Biome state is just { id, endsAt } (endsAt = absolute time in ms).
// There is no history and no "next biome", so no order can exist.
import { BIOMES, BIOME_ROTATION } from '../data/biomes.js';

// Weighted random pick from ALL biomes, every time (the previous one included).
export function pickBiome(random = Math.random, biomes = BIOMES) {
  const total = biomes.reduce((sum, b) => sum + b.weight, 0);
  if (!(total > 0)) throw new RangeError('pickBiome: total weight must be above 0');
  const r = random() * total; // 0 up to (not including) total
  let cumulative = 0;
  for (const biome of biomes) {
    cumulative += biome.weight;
    if (r < cumulative) return biome;
  }
  return biomes[biomes.length - 1]; // guards against float rounding at the very end
}

// Random duration, a whole number of steps from min to max INCLUSIVE.
export function pickDurationMs(random = Math.random, rotation = BIOME_ROTATION) {
  const steps = Math.round((rotation.maxDurationMs - rotation.minDurationMs) / rotation.stepMs);
  const step = Math.min(steps, Math.floor(random() * (steps + 1)));
  return rotation.minDurationMs + step * rotation.stepMs;
}

// A brand-new biome starting at `now`: draw 1 picks the biome, draw 2 picks the duration.
export function startBiome(now, random = Math.random, biomes = BIOMES, rotation = BIOME_ROTATION) {
  const biome = pickBiome(random, biomes);
  return { id: biome.id, endsAt: now + pickDurationMs(random, rotation) };
}

// The game always starts in the fallback biome (Normal), with a random duration.
export function initialBiome(now, random = Math.random, rotation = BIOME_ROTATION) {
  return { id: rotation.fallbackId, endsAt: now + pickDurationMs(random, rotation) };
}

// Call at the start of every roll (and from the UI ticker).
// Still running -> unchanged. Ended (or missing) -> ONE new biome starting at `now`.
// No catch-up: if many periods passed while the tab slept, they are simply skipped.
export function syncBiome(state, now, random = Math.random, biomes = BIOMES, rotation = BIOME_ROTATION) {
  if (state && state.endsAt > now) return { state, changed: false };
  return { state: startBiome(now, random, biomes, rotation), changed: true };
}

// The biome definition for a state. Unknown or missing id -> the fallback (Normal).
export function biomeOf(state, biomes = BIOMES, rotation = BIOME_ROTATION) {
  return biomes.find((b) => b.id === state?.id) ?? biomes.find((b) => b.id === rotation.fallbackId);
}

// Auras that can roll right now. No `biomes` field = rolls everywhere.
export function poolForBiome(auras, biomeId) {
  return auras.filter((a) => !a.biomes || a.biomes.includes(biomeId));
}

// Puts the biome's Luck into player.luckMultipliers.biome (like gear does for "gear").
// Other keys (gear, potions) are kept. Normal's x1 just removes the key.
export function applyBiomeEffects(player, biome) {
  const luckMultipliers = { ...player.luckMultipliers };
  if (biome.luckMultiplier !== 1) luckMultipliers.biome = biome.luckMultiplier;
  else delete luckMultipliers.biome;
  player.luckMultipliers = luckMultipliers;
}