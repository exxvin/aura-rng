import { BASE_LUCK } from '../data/config.js';
import { getTotalLuck, getBonusRoll } from './luck.js';
import { rollAura } from './rng.js';
import { applyBuffsToPlayer, consumeCharges } from './buffs.js';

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

// Same roll, with active potions added for this one roll only.
// `now` is captured once by the caller, so the roll and the charge use the same moment.
// Returns `buffsAfter` but does NOT apply it: the caller commits it only after the
// roll has really succeeded. If rolling throws, nothing is counted and nothing is spent.
export function performBuffedRoll(player, buffs, auras, now, potionOf, random = Math.random) {
  const effective = applyBuffsToPlayer(player, buffs, now, potionOf);
  const roll = performRoll(effective, auras, random);
  player.rollCount = effective.rollCount;
  return { ...roll, buffsAfter: consumeCharges(buffs, now) };
}