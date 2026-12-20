import test from 'node:test';
import assert from 'node:assert/strict';
import { pruneExpired, addBuff, drinkPotion, buffMultipliers, applyBuffsToPlayer, consumeCharges } from '../src/logic/buffs.js';
import { createPlayer, performBuffedRoll } from '../src/logic/roll.js';
import { getTotalLuck } from '../src/logic/luck.js';
import { craftPotion } from '../src/logic/crafting.js';
import { validateContent } from '../src/logic/validate.js';
import { AURAS } from '../src/data/auras.js';
import { MAX_TIMED_POTION_DURATION_MS } from '../src/data/potions.js';
import { TIERS } from '../src/data/tiers.js';

const LUCK_TIMED = { id: 't-luck', name: 'T', effect: 'luck', multiplier: 2, durationMs: 1000 };
const LUCK_ONCE = { id: 'o-luck', name: 'O', effect: 'luck', multiplier: 5, charges: 1 };
const SPEED_TIMED = { id: 't-speed', name: 'S', effect: 'rollSpeed', multiplier: 1.5, durationMs: 1000 };
const POTS = { 't-luck': LUCK_TIMED, 'o-luck': LUCK_ONCE, 't-speed': SPEED_TIMED };
const potionOf = (id) => POTS[id];
const half = () => 0.5;

test('pruneExpired: timed buff is gone at exactly expiresAt', () => {
  const buffs = [{ id: 't-luck', expiresAt: 1000 }];
  assert.equal(pruneExpired(buffs, 999).length, 1);
  assert.equal(pruneExpired(buffs, 1000).length, 0);
});

test('pruneExpired: keeps single-use buffs with charges left', () => {
  assert.equal(pruneExpired([{ id: 'o-luck', rollsLeft: 1 }], 99999).length, 1);
});

test('addBuff: timed potion is added with an absolute expiry', () => {
  const r = addBuff([], LUCK_TIMED, 100);
  assert.deepEqual(r.buffs, [{ id: 't-luck', expiresAt: 1100 }]);
});

test('addBuff: drinking a timed potion adds to its remaining timer, no second copy', () => {
  const before = [{ id: 't-luck', expiresAt: 500 }];
  const r = addBuff(before, LUCK_TIMED, 400);
  assert.deepEqual(r.buffs, [{ id: 't-luck', expiresAt: 1500 }]);
  assert.deepEqual(before, [{ id: 't-luck', expiresAt: 500 }]); // input untouched
});

test('addBuff: expired timed potion starts a fresh duration', () => {
  const r = addBuff([{ id: 't-luck', expiresAt: 100 }], LUCK_TIMED, 100);
  assert.deepEqual(r.buffs, [{ id: 't-luck', expiresAt: 1100 }]);
});

test('addBuff: each timed potion stacks independently and keeps one active entry', () => {
  const existing = [
    { id: 't-luck', expiresAt: 600 },
    { id: 't-speed', expiresAt: 700 },
  ];
  const r = addBuff(existing, LUCK_TIMED, 100);
  assert.deepEqual(r.buffs, [
    { id: 't-speed', expiresAt: 700 },
    { id: 't-luck', expiresAt: 1600 },
  ]);
});

test('addBuff: timed potion duration is capped at the configured maximum', () => {
  const nearlyFull = [{ id: 't-luck', expiresAt: MAX_TIMED_POTION_DURATION_MS - 500 }];
  const capped = addBuff(nearlyFull, LUCK_TIMED, 0);
  assert.deepEqual(capped.buffs, [{ id: 't-luck', expiresAt: MAX_TIMED_POTION_DURATION_MS }]);
  const alreadyFull = addBuff(capped.buffs, LUCK_TIMED, 0);
  assert.deepEqual(alreadyFull.buffs, capped.buffs);
});

test('addBuff: increasing the configured maximum needs no stacking algorithm change', () => {
  const maxDuration = 90 * 60 * 1000;
  const existing = [{ id: 't-luck', expiresAt: maxDuration - 500 }];
  const r = addBuff(existing, LUCK_TIMED, 0, maxDuration);
  assert.deepEqual(r.buffs, [{ id: 't-luck', expiresAt: maxDuration }]);
});

test('addBuff: single-use potion is refused while one is active', () => {
  const r = addBuff([{ id: 'o-luck', rollsLeft: 1 }], LUCK_ONCE, 0);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'already-active');
});

test('addBuff: single-use potion is added with its charges', () => {
  assert.deepEqual(addBuff([], LUCK_ONCE, 0).buffs, [{ id: 'o-luck', rollsLeft: 1 }]);
});

test('addBuff: different potions live side by side', () => {
  const a = addBuff([], LUCK_TIMED, 0).buffs;
  const b = addBuff(a, SPEED_TIMED, 0).buffs;
  assert.equal(b.length, 2);
});

test('buffMultipliers: sorts by effect, skips expired and unknown potions', () => {
  const buffs = [
    { id: 't-luck', expiresAt: 500 },
    { id: 't-speed', expiresAt: 50 },
    { id: 'ghost', expiresAt: 500 },
  ];
  assert.deepEqual(buffMultipliers(buffs, 100, potionOf), { luck: { 'potion:t-luck': 2 }, rollSpeed: {} });
});

test('applyBuffsToPlayer: returns a copy, keeps gear, never mutates the player', () => {
  const player = { baseLuck: 1, luckMultipliers: { gear: 2 }, speedMultipliers: { gear: 1.1 }, rollCount: 3 };
  const copy = applyBuffsToPlayer(player, [{ id: 't-luck', expiresAt: 500 }, { id: 't-speed', expiresAt: 500 }], 0, potionOf);
  assert.deepEqual(copy.luckMultipliers, { gear: 2, 'potion:t-luck': 2 });
  assert.deepEqual(copy.speedMultipliers, { gear: 1.1, 'potion:t-speed': 1.5 });
  assert.deepEqual(player.luckMultipliers, { gear: 2 });
  assert.deepEqual(player.speedMultipliers, { gear: 1.1 });
});

test('stacking: gear x timed potion x single-use potion multiply in the real Luck formula', () => {
  const player = { baseLuck: 1, luckMultipliers: { gear: 2 }, rollCount: 0 };
  const buffs = [{ id: 't-luck', expiresAt: 500 }, { id: 'o-luck', rollsLeft: 1 }];
  const eff = applyBuffsToPlayer(player, buffs, 0, potionOf);
  const ratio = getTotalLuck(eff, 1) / getTotalLuck(player, 1);
  assert.ok(Math.abs(ratio - 10) < 1e-9, `expected x10 from potions, got x${ratio}`);
});

test('consumeCharges: one charge off single-use, removed at 0, timed untouched', () => {
  const buffs = [{ id: 'o-luck', rollsLeft: 1 }, { id: 't-luck', expiresAt: 500 }];
  assert.deepEqual(consumeCharges(buffs, 0), [{ id: 't-luck', expiresAt: 500 }]);
  const two = [{ id: 'x', rollsLeft: 2 }];
  assert.deepEqual(consumeCharges(two, 0), [{ id: 'x', rollsLeft: 1 }]);
});

test('drinkPotion: refused with no stock, nothing changes', () => {
  const r = drinkPotion({}, [], LUCK_TIMED, 0);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'no-potion');
});

test('drinkPotion: spends one from stock and removes the key at 0', () => {
  const r = drinkPotion({ 't-luck': 1, 't-speed': 2 }, [], LUCK_TIMED, 0);
  assert.equal(r.ok, true);
  assert.deepEqual(r.stock, { 't-speed': 2 });
  assert.equal(r.buffs.length, 1);
});

test('drinkPotion: refused when a single-use one is active, potion not spent', () => {
  const stock = { 'o-luck': 1 };
  const r = drinkPotion(stock, [{ id: 'o-luck', rollsLeft: 1 }], LUCK_ONCE, 0);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'already-active');
  assert.deepEqual(r.stock, { 'o-luck': 1 });
});

test('performBuffedRoll: counts the roll, spends ONE charge, leaves inputs untouched', () => {
  const player = createPlayer();
  const buffs = [{ id: 'o-luck', rollsLeft: 1 }];
  const roll = performBuffedRoll(player, buffs, AURAS, 0, potionOf, half);
  assert.equal(player.rollCount, 1);
  assert.deepEqual(roll.buffsAfter, []);
  assert.deepEqual(buffs, [{ id: 'o-luck', rollsLeft: 1 }]); // caller decides when to commit
  assert.deepEqual(player.luckMultipliers, {});               // real player never gets potion keys
});

test('performBuffedRoll: a bonus roll is still one action, one charge', () => {
  const player = createPlayer();
  player.rollCount = 9; // next roll is number 10
  const buffs = [{ id: 'o-luck', rollsLeft: 2 }];
  const roll = performBuffedRoll(player, buffs, AURAS, 0, potionOf, half);
  assert.equal(roll.rollNumber, 10);
  assert.deepEqual(roll.buffsAfter, [{ id: 'o-luck', rollsLeft: 1 }]);
});

test('performBuffedRoll: if rolling throws, nothing is counted and nothing is spent', () => {
  const player = createPlayer();
  const buffs = [{ id: 'o-luck', rollsLeft: 1 }];
  const boom = () => { throw new Error('boom'); };
  assert.throws(() => performBuffedRoll(player, buffs, AURAS, 0, potionOf, boom));
  assert.equal(player.rollCount, 0);
  assert.deepEqual(buffs, [{ id: 'o-luck', rollsLeft: 1 }]);
});

const tierOfKey = (k) => k.split('-')[0];
const potionRecipe = { id: 'r', result: 't-luck', ingredients: [{ tier: 'common', count: 2 }] };

test('craftPotion: spends the oldest stored Auras and adds to stock', () => {
  const inv = { capacity: 10, items: ['common-1', 'common-2', 'uncommon-1', 'common-3'], pending: 'common-9' };
  const r = craftPotion(inv, { 't-luck': 1 }, potionRecipe, tierOfKey);
  assert.equal(r.ok, true);
  assert.deepEqual(r.inventory.items, ['uncommon-1', 'common-3']);
  assert.equal(r.inventory.pending, 'common-9');
  assert.deepEqual(r.stock, { 't-luck': 2 });
});

test('craftPotion: missing materials changes nothing', () => {
  const inv = { capacity: 10, items: ['common-1'], pending: null };
  const r = craftPotion(inv, {}, potionRecipe, tierOfKey);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'missing-materials');
  assert.equal(r.inventory, inv);
  assert.deepEqual(r.stock, {});
});

test('validate: the real potion data is clean', () => {
  const errors = validateContent(AURAS, TIERS).filter((e) => e.startsWith('Potion'));
  assert.deepEqual(errors, []);
});

test('validate: catches bad potions', () => {
  const bad = [
    { id: 'a', name: 'A', effect: 'luck', multiplier: 0, durationMs: 1000 },
    { id: 'a', name: 'A', effect: 'speed', multiplier: 2, durationMs: 1000 },
    { id: 'b', name: 'B', effect: 'luck', multiplier: 2 },
    { id: 'c', name: 'C', effect: 'rollSpeed', multiplier: 2, charges: 1 },
  ];
  const errors = validateContent(AURAS, TIERS, undefined, undefined, bad, []).filter((e) => e.startsWith('Potion'));
  assert.ok(errors.some((e) => e.includes('multiplier')));
  assert.ok(errors.some((e) => e.includes('duplicate id')));
  assert.ok(errors.some((e) => e.includes('effect must be')));
  assert.ok(errors.some((e) => e.includes('exactly one')));
  assert.ok(errors.some((e) => e.includes('single-use potions can only boost luck')));
});

test('validate: catches bad potion recipes', () => {
  const potions = [{ id: 'a', name: 'A', effect: 'luck', multiplier: 2, durationMs: 1000 }];
  const bad = [{ id: 'r', result: 'nope', ingredients: [{ tier: 'ghost', count: 0 }, { tier: 'ghost', count: 1 }] }];
  const errors = validateContent(AURAS, TIERS, undefined, undefined, potions, bad).filter((e) => e.startsWith('Potion'));
  assert.ok(errors.some((e) => e.includes('unknown result')));
  assert.ok(errors.some((e) => e.includes('unknown tier')));
  assert.ok(errors.some((e) => e.includes('bad count')));
  assert.ok(errors.some((e) => e.includes('listed twice')));
});