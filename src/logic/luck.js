import { BONUS_ROLLS } from '../data/config.js';

// Does this bonus fire on this roll? Fires AFTER every N-th roll: N+1, 2N+1, ...
// (rollNumber > 1 stops roll 1 from counting as "after roll 0".)
function fires(bonus, rollNumber) {
  return bonus.every > 0 && rollNumber > 1 && (rollNumber - 1) % bonus.every === 0;
}

// Returns the bonus that applies to this roll (highest multiplier wins), or null.
export function getBonusRoll(rollNumber, bonuses = BONUS_ROLLS) {
  let best = null;
  for (const bonus of bonuses) {
    if (fires(bonus, rollNumber) && (!best || bonus.multiplier > best.multiplier)) best = bonus;
  }
  return best;
}

// Total Luck for ONE roll. Reads the player, never changes it, so the bonus can't stick.
// Future systems (potions, biomes) just add an entry to player.luckMultipliers.
// player.bonusBoost (from gear) strengthens the bonus multiplier only.
export function getTotalLuck(player, rollNumber, bonuses = BONUS_ROLLS) {
  let luck = player.baseLuck;
  for (const multiplier of Object.values(player.luckMultipliers)) luck *= multiplier;
  const bonus = getBonusRoll(rollNumber, bonuses);
  if (bonus) luck *= bonus.multiplier * (player.bonusBoost ?? 1);
  return luck;
}