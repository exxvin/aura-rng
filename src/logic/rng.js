// Pure RNG logic: no DOM, no global game state. Everything it needs is passed in.

// The Luck formula from the design doc.
export function effectiveDenominator(baseDenominator, luck) {
  return Math.max(1, baseDenominator / luck);
}

// Turns a list of "1 in N" auras into MUTUALLY EXCLUSIVE probabilities that sum to 1.
//
// Method ("rarest first"): walk from the rarest aura to the most common.
// Each aura gets a 1/effectiveN chance *of the probability that is still unclaimed*.
// Whatever is left at the end goes to the most common aura (the fallback).
// Returned list is sorted rarest first.
export function getProbabilities(auras, luck) {
  if (!Array.isArray(auras) || auras.length === 0) {
    throw new Error('getProbabilities: auras must be a non-empty array');
  }
  if (!Number.isFinite(luck) || luck <= 0) {
    throw new RangeError(`getProbabilities: luck must be a positive number, got ${luck}`);
  }

  // [...auras] copies first so we never reorder the caller's array.
  // Array.sort is stable, so equal rarities keep their original order.
  const sorted = [...auras].sort((a, b) => b.baseRarity - a.baseRarity);

  let remaining = 1; // probability not yet handed out
  return sorted.map((aura, i) => {
    const effN = effectiveDenominator(aura.baseRarity, luck);
    const isFallback = i === sorted.length - 1;
    const probability = isFallback ? remaining : remaining / effN;
    remaining -= probability;
    return { aura, effectiveDenominator: effN, probability };
  });
}

// Picks one aura. `random` is injectable so tests can control it (defaults to Math.random).
export function rollAura(auras, luck, random = Math.random) {
  const table = getProbabilities(auras, luck);
  const r = random(); // uniform in [0, 1)
  let cumulative = 0;
  for (const entry of table) {
    cumulative += entry.probability;
    if (r < cumulative) return entry.aura;
  }
  return table[table.length - 1].aura; // guards against float rounding at the very end
}