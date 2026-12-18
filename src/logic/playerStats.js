// Copies equipped-gear effects onto the player. No DOM.
// Left Hand `luck` goes into luckMultipliers (under the key "gear"),
// Right Hand `bonusBoost` becomes player.bonusBoost.
// Other multipliers (future potions, biomes) are left alone.
export function applyGearEffects(player, effects) {
  const luckMultipliers = { ...player.luckMultipliers };
  if (effects.luck) luckMultipliers.gear = effects.luck;
  else delete luckMultipliers.gear;
  player.luckMultipliers = luckMultipliers;
  player.bonusBoost = effects.bonusBoost ?? 1;
}