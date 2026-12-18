import test from 'node:test';
import assert from 'node:assert/strict';
import { TIERS } from '../src/data/tiers.js';
import { AURAS } from '../src/data/auras.js';
import { validateContent } from '../src/logic/validate.js';
import { applyGearEffects } from '../src/logic/playerStats.js';
import {
  getRollInterval, normalizeSettings, canRollNow, decideAutoAction,
} from '../src/logic/autoRoll.js';

// Small helpers so each test stays one or two lines.
const inv = (items = 0, pending = null, capacity = 3) => ({
  capacity, items: Array(items).fill('x'), equipped: null, pending, discovered: {},
});
const settings = (patch = {}) => normalizeSettings(patch, TIERS);
const decide = (tier, i = inv(), s = settings()) => decideAutoAction(tier, i, s, TIERS);

// ---- Roll interval ----
test('interval: no sources uses the base interval', () => {
  assert.equal(getRollInterval({ speedMultipliers: {} }), 2000);
  assert.equal(getRollInterval({}), 2000); // player without speedMultipliers
});

test('interval: sources multiply', () => {
  assert.equal(getRollInterval({ speedMultipliers: { gear: 1.25 } }), 1600);
  const both = getRollInterval({ speedMultipliers: { gear: 1.25, potion: 1.5 } });
  assert.ok(Math.abs(both - 1066.67) < 0.1);
});

test('interval: never goes below the minimum, bad values fall back', () => {
  assert.equal(getRollInterval({ speedMultipliers: { gear: 1000 } }), 250);
  assert.equal(getRollInterval({ speedMultipliers: { gear: 0 } }), 2000);
  assert.equal(getRollInterval({ speedMultipliers: { gear: NaN } }), 2000);
});

// ---- Gear -> speedMultipliers ----
test('applyGearEffects: rollSpeed lands in speedMultipliers.gear and keeps other sources', () => {
  const player = { luckMultipliers: {}, speedMultipliers: { potion: 1.5 } };
  applyGearEffects(player, { rollSpeed: 1.5 });
  assert.deepEqual(player.speedMultipliers, { potion: 1.5, gear: 1.5 });
  applyGearEffects(player, {});
  assert.deepEqual(player.speedMultipliers, { potion: 1.5 });
});

// ---- Settings ----
test('settings: defaults keep Auto-Trash OFF', () => {
  const s = settings();
  assert.equal(s.autoTrash, false);
  assert.equal(s.autoStore, true);
  assert.equal(s.pauseAtTier, 'legendary');
});

test('settings: trash tier is always below the pause tier', () => {
  const s = settings({ autoTrash: true, pauseAtTier: 'rare', trashUpToTier: 'mythic' });
  assert.equal(s.trashUpToTier, 'uncommon');
  assert.equal(settings({ autoTrash: true, trashUpToTier: 'legendary' }).trashUpToTier, 'epic');
});

test('settings: unknown tier ids fall back safely; lowest pause tier disables trash', () => {
  const s = settings({ pauseAtTier: 'nope', trashUpToTier: 'nope', autoTrash: true });
  assert.equal(s.pauseAtTier, 'mythic');
  assert.equal(s.trashUpToTier, 'common');
  assert.equal(settings({ pauseAtTier: 'common', autoTrash: true }).autoTrash, false);
});

// ---- Pre-roll check ----
test('canRollNow: pending Aura blocks', () => {
  assert.equal(canRollNow(inv(0, 'a'), settings()).ok, false);
});

test('canRollNow: full bag blocks only when Auto-Trash is off', () => {
  const r = canRollNow(inv(3), settings());
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'Inventory full');
  assert.equal(canRollNow(inv(3), settings({ autoTrash: true })).ok, true);
  assert.equal(canRollNow(inv(2), settings()).ok, true);
});

// ---- Decisions ----
test('decide: ordinary Aura is stored', () => {
  assert.equal(decide('rare').action, 'store');
});

test('decide: Aura at or above the stop tier pauses with its tier name', () => {
  const r = decide('legendary');
  assert.equal(r.action, 'pause');
  assert.equal(r.reason, 'Legendary reached');
  assert.equal(decide('mythic').action, 'pause');
});

test('decide: full bag pauses, Auto-Store off pauses, unknown tier pauses', () => {
  assert.equal(decide('rare', inv(3)).reason, 'Inventory full');
  assert.equal(decide('rare', inv(0), settings({ autoStore: false })).reason, 'Auto-Store is off');
  assert.equal(decide('???').action, 'pause');
});

test('decide: eligible Aura is trashed even when the bag is full', () => {
  const s = settings({ autoTrash: true });
  assert.equal(decide('common', inv(3), s).action, 'trash');
  assert.equal(decide('uncommon', inv(3), s).action, 'pause'); // not eligible, bag full
});

test('decide: a valuable Aura is never trashed, even with hand-made bad settings', () => {
  const bad = { autoStore: true, autoTrash: true, pauseAtTier: 'rare', trashUpToTier: 'mythic' };
  assert.equal(decideAutoAction('epic', inv(), bad, TIERS).action, 'pause');
});

test('decide: never changes the inventory it is given', () => {
  const frozen = Object.freeze({ ...inv(1, 'a'), items: Object.freeze(['x']) });
  assert.doesNotThrow(() => decide('legendary', frozen));
  assert.equal(frozen.pending, 'a');
});

// ---- Data validation ----
test('validateContent: real data is valid (including bonuses and rollSpeed)', () => {
  assert.deepEqual(validateContent(AURAS, TIERS), []);
});

test('validateContent: catches bad bonuses and bad gear effects', () => {
  const bonuses = [
    { id: 'a', every: 10, multiplier: 2 },
    { id: 'a', every: 0, multiplier: -1 },
  ];
  const equipment = [{ id: 'g', effects: { rollSpeed: 0 } }];
  const errors = validateContent(AURAS, TIERS, bonuses, equipment);
  assert.ok(errors.some((e) => e.includes('Duplicate bonus id')));
  assert.ok(errors.some((e) => e.includes('every must be')));
  assert.ok(errors.some((e) => e.includes('multiplier must be')));
  assert.ok(errors.some((e) => e.includes('rollSpeed')));
});