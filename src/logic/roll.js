import { BASE_LUCK } from '../data/config.js';
import { getTotalLuck, getBonusRoll } from './luck.js';
import { rollAura } from './rng.js';

export function createPlayer() {
  return { baseLuck: BASE_LUCK, luckMultipliers: {}, rollCount: 0 };
}

// Glue: works out this roll's Luck, rolls, then counts the roll.
// `bonus` is the bonus object that applied (e.g. Gold Roll) or null.
export function performRoll(player, auras, random = Math.random) {
  const rollNumber = player.rollCount + 1;
  const luck = getTotalLuck(player, rollNumber);
  const aura = rollAura(auras, luck, random); // if this throws, the roll is not counted
  player.rollCount = rollNumber;
  return { aura, luck, rollNumber, bonus: getBonusRoll(rollNumber) };
}