import test from 'node:test';
import assert from 'node:assert/strict';
import {
  pickBiome, pickDurationMs, startBiome, initialBiome, syncBiome,
  biomeOf, poolForBiome, applyBiomeEffects,
} from '../src/logic/biomes.js';
import { getCollection, cardKind } from '../src/logic/collection.js';
import { getProbabilities } from '../src/logic/rng.js';
import { getTotalLuck } from '../src/logic/luck.js';
import { validateContent } from '../src/logic/validate.js';
import { BIOMES, BIOME_ROTATION } from '../src/data/biomes.js';
import { AURAS } from '../src/data/auras.js';
import { TIERS } from '../src/data/tiers.js';

const TEST_BIOMES = [{ id: 'a', weight: 1 }, { id: 'b', weight: 3 }];
const TEST_ROT = { fallbackId: 'a', minDurationMs: 1000, maxDurationMs: 3000, stepMs: 1000 };
const zero = () => 0;
const boom = () => { throw new Error('random must not be called'); };

// Feeds exact values to random(); throws if called more often than planned.
const seq = (...values) => {
  let i = 0;
  return () => {
    if (i >= values.length) throw new Error('random called too many times');
    return values[i++];
  };
};

// Small seeded random generator, so "random" tests give the same result every run.
function seeded(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('pickBiome: weighted boundaries', () => {
  assert.equal(pickBiome(() => 0, TEST_BIOMES).id, 'a');
  assert.equal(pickBiome(() => 0.24, TEST_BIOMES).id, 'a');
  assert.equal(pickBiome(() => 0.25, TEST_BIOMES).id, 'b');
  assert.equal(pickBiome(() => 0.999999, TEST_BIOMES).id, 'b');
});

test('pickBiome: frequencies follow the weights', () => {
  const random = seeded(12345);
  let b = 0;
  const n = 20000;
  for (let i = 0; i < n; i++) if (pickBiome(random, TEST_BIOMES).id === 'b') b++;
  assert.ok(Math.abs(b / n - 0.75) < 0.02, `expected about 0.75, got ${b / n}`);
});

test('pickBiome: refuses a table with no weight', () => {
  assert.throws(() => pickBiome(zero, []), RangeError);
  assert.throws(() => pickBiome(zero, [{ id: 'x', weight: 0 }]), RangeError);
});

test('pickDurationMs: both extremes are reachable, never outside', () => {
  assert.equal(pickDurationMs(() => 0, TEST_ROT), 1000);
  assert.equal(pickDurationMs(() => 0.999999, TEST_ROT), 3000);
  assert.equal(pickDurationMs(() => 0, BIOME_ROTATION), 120000);
  assert.equal(pickDurationMs(() => 0.9999999, BIOME_ROTATION), 300000);
});

test('pickDurationMs: always 2 to 5 minutes, on a whole-second step', () => {
  const random = seeded(99);
  for (let i = 0; i < 2000; i++) {
    const d = pickDurationMs(random, BIOME_ROTATION);
    assert.ok(d >= 120000 && d <= 300000);
    assert.equal(d % 1000, 0);
  }
});

test('startBiome: draw 1 picks the biome, draw 2 the duration; state is only id + endsAt', () => {
  const state = startBiome(5000, seq(0.9, 0), TEST_BIOMES, TEST_ROT);
  assert.deepEqual(state, { id: 'b', endsAt: 6000 });
  assert.deepEqual(Object.keys(state).sort(), ['endsAt', 'id']);
});

test('initialBiome: starts in the fallback biome with a random duration', () => {
  assert.deepEqual(initialBiome(50, seq(0.5), TEST_ROT), { id: 'a', endsAt: 2050 });
});

test('syncBiome: a running biome is returned unchanged and nothing is drawn', () => {
  const state = { id: 'a', endsAt: 100 };
  const r = syncBiome(state, 99, boom, TEST_BIOMES, TEST_ROT);
  assert.equal(r.changed, false);
  assert.equal(r.state, state);
});

test('syncBiome: at exactly endsAt the biome is over and a new one starts', () => {
  const r = syncBiome({ id: 'a', endsAt: 100 }, 100, zero, TEST_BIOMES, TEST_ROT);
  assert.equal(r.changed, true);
  assert.deepEqual(r.state, { id: 'a', endsAt: 1100 });
});

test('syncBiome: the same biome may repeat (a fresh timer)', () => {
  const first = { id: 'a', endsAt: 100 };
  let state = first;
  for (let i = 0; i < 5; i++) {
    state = syncBiome(state, state.endsAt, zero, TEST_BIOMES, TEST_ROT).state;
    assert.equal(state.id, 'a'); // every draw picked "a" five times in a row
  }
  assert.ok(state.endsAt > first.endsAt);
});

test('syncBiome: no state yet starts one', () => {
  assert.equal(syncBiome(null, 0, zero, TEST_BIOMES, TEST_ROT).changed, true);
});

test('syncBiome: no catch-up, many missed periods give ONE new biome starting now', () => {
  const r = syncBiome({ id: 'a', endsAt: 100 }, 10_000_000, seq(0, 0), TEST_BIOMES, TEST_ROT);
  assert.deepEqual(r.state, { id: 'a', endsAt: 10_001_000 }); // seq would throw on a 3rd draw
});

test('biomeOf: unknown or missing state falls back to Normal', () => {
  assert.equal(biomeOf({ id: 'starfall' }).id, 'starfall');
  assert.equal(biomeOf({ id: 'ghost' }).id, 'normal');
  assert.equal(biomeOf(null).id, 'normal');
  assert.equal(biomeOf(undefined).id, 'normal');
});

test('poolForBiome: no biomes field rolls everywhere, exclusive only in its biomes', () => {
  const auras = [{ id: 'x' }, { id: 'y', biomes: ['s'] }, { id: 'z', biomes: ['s', 't'] }];
  assert.deepEqual(poolForBiome(auras, 'n').map((a) => a.id), ['x']);
  assert.deepEqual(poolForBiome(auras, 's').map((a) => a.id), ['x', 'y', 'z']);
  assert.deepEqual(poolForBiome(auras, 't').map((a) => a.id), ['x', 'z']);
});

test('poolForBiome: real data, exclusives only in their biome, never an empty pool', () => {
  const ids = (biome) => poolForBiome(AURAS, biome).map((a) => a.id);
  for (const b of BIOMES) {
    assert.ok(ids(b.id).length > 0);
    assert.ok(ids(b.id).includes('dust'));
  }
  assert.ok(!ids('normal').includes('comet') && !ids('normal').includes('blight'));
  assert.ok(ids('starfall').includes('comet') && !ids('starfall').includes('blight'));
  assert.ok(ids('corruption').includes('blight') && !ids('corruption').includes('comet'));
});

test('applyBiomeEffects: sets the biome key, keeps other keys, never edits the old object', () => {
  const player = { baseLuck: 1, luckMultipliers: { gear: 2, 'potion:x': 3 }, rollCount: 0 };
  const before = player.luckMultipliers;
  applyBiomeEffects(player, { luckMultiplier: 3 });
  assert.deepEqual(player.luckMultipliers, { gear: 2, 'potion:x': 3, biome: 3 });
  assert.deepEqual(before, { gear: 2, 'potion:x': 3 });
  applyBiomeEffects(player, { luckMultiplier: 1 });
  assert.deepEqual(player.luckMultipliers, { gear: 2, 'potion:x': 3 });
});

test('applyBiomeEffects: biome Luck multiplies with gear in the real Luck formula', () => {
  const player = { baseLuck: 1, luckMultipliers: { gear: 2 }, rollCount: 0 };
  applyBiomeEffects(player, { luckMultiplier: 3 });
  assert.equal(getTotalLuck(player, 1), 6);
});

const probsOf = (pool) => Object.fromEntries(getProbabilities(pool, 1).map((e) => [e.aura.id, e.probability]));

test('filtered pool: rarer Auras unchanged, less-rare Auras shrink by exactly 1/N of the exclusive one', () => {
  const normal = probsOf(poolForBiome(AURAS, 'normal'));
  const star = probsOf(poolForBiome(AURAS, 'starfall'));
  for (const id of ['genesis', 'eclipse', 'rift']) {
    assert.ok(Math.abs(star[id] - normal[id]) < 1e-15, `${id} should be unchanged`);
  }
  for (const id of ['stardust', 'prism', 'droplet', 'breeze', 'ember']) {
    assert.ok(Math.abs(star[id] / normal[id] - (1 - 1 / 20000)) < 1e-12, `${id} should shrink by 1/20000`);
  }
});

test('filtered pool: probabilities sum to 1 in every biome', () => {
  for (const b of BIOMES) {
    const sum = Object.values(probsOf(poolForBiome(AURAS, b.id))).reduce((s, p) => s + p, 0);
    assert.ok(Math.abs(sum - 1) < 1e-12, `${b.id} sums to ${sum}`);
  }
});

const mk = (id, baseRarity, extra = {}) => ({
  id, name: id, baseRarity, tier: 'common', visual: { color: '#aaaaaa' }, description: '', ...extra,
});

test('validate: the real data is clean', () => {
  assert.deepEqual(validateContent(AURAS, TIERS), []);
});

test('validate: catches bad biome and rotation data', () => {
  const bad = [
    { id: 'normal', name: 'N', weight: 0, luckMultiplier: 2 },
    { id: 'normal', name: 'N2', weight: 1, luckMultiplier: 0 },
  ];
  const rot = { fallbackId: 'ghost', minDurationMs: 300000, maxDurationMs: 120000, stepMs: 1000 };
  const e1 = validateContent(AURAS, TIERS, undefined, undefined, undefined, undefined, bad, rot);
  for (const part of ['duplicate id', 'weight must', 'luckMultiplier must', 'fallback biome "ghost"', 'must not be above']) {
    assert.ok(e1.some((e) => e.includes(part)), `missing: ${part}`);
  }
  const one = [{ id: 'normal', name: 'N', weight: 1, luckMultiplier: 2 }];
  const rot2 = { fallbackId: 'normal', minDurationMs: 120000, maxDurationMs: 300500, stepMs: 1000 };
  const e2 = validateContent([mk('a', 10)], TIERS, undefined, undefined, undefined, undefined, one, rot2);
  assert.ok(e2.some((e) => e.includes('must have luckMultiplier 1')));
  assert.ok(e2.some((e) => e.includes('whole number of steps')));
});

test('validate: catches bad exclusive Auras', () => {
  const e1 = validateContent([mk('a', 10), mk('b', 50, { biomes: ['nope'] }), mk('c', 60, { biomes: [] })], TIERS);
  assert.ok(e1.some((e) => e.includes('unknown biome "nope"')));
  assert.ok(e1.some((e) => e.includes('non-empty list')));
  const e2 = validateContent([mk('a', 10), mk('b', 10, { biomes: ['starfall'] })], TIERS);
  assert.ok(e2.some((e) => e.includes('must be rarer')));
  const e3 = validateContent([mk('only', 10, { biomes: ['starfall'] })], TIERS);
  assert.ok(e3.some((e) => e.includes('at least one Aura')));
});

const keyOf = (a) => a.id;

test('collection: the total counts exclusives; undiscovered exclusives go last in data order', () => {
  const c = getCollection(AURAS, {}, keyOf);
  assert.equal(c.total, AURAS.length);
  assert.equal(c.found, 0);
  assert.deepEqual(c.entries.slice(-2).map((e) => e.aura.id), ['comet', 'blight']);
  const rest = c.entries.slice(0, -2).map((e) => e.aura.baseRarity);
  assert.deepEqual(rest, [...rest].sort((a, b) => a - b));
});

test('collection: a discovered exclusive moves to its normal rarity position', () => {
  const ids = getCollection(AURAS, { comet: 2 }, keyOf).entries.map((e) => e.aura.id);
  const i = ids.indexOf('comet');
  assert.equal(ids[i - 1], 'stardust');
  assert.equal(ids[i + 1], 'rift');
  assert.equal(ids[ids.length - 1], 'blight');
  assert.equal(getCollection(AURAS, { comet: 2 }, keyOf).found, 1);
});

test('cardKind: full, locked or special', () => {
  const byId = (c, id) => c.entries.find((e) => e.aura.id === id);
  const c = getCollection(AURAS, { dust: 1 }, keyOf);
  assert.equal(cardKind(byId(c, 'dust')), 'full');
  assert.equal(cardKind(byId(c, 'droplet')), 'locked');
  assert.equal(cardKind(byId(c, 'comet')), 'special');
  assert.equal(cardKind(byId(getCollection(AURAS, { comet: 1 }, keyOf), 'comet')), 'full');
});