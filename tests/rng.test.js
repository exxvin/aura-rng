import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AURAS } from '../src/data/auras.js';
import { TIERS } from '../src/data/tiers.js';
import { effectiveDenominator, getProbabilities, rollAura } from '../src/logic/rng.js';
import { getTotalLuck, getBonusRoll } from '../src/logic/luck.js';
import { createPlayer, performRoll } from '../src/logic/roll.js';
import { validateContent } from '../src/logic/validate.js';

const aura = (id, baseRarity, tier = 'common') => ({ id, name: id, baseRarity, tier, visual: { color: '#aaaaaa' } });
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const close = (a, b, rel = 1e-9) => assert.ok(Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b)), `${a} vs ${b}`);

// Small seeded PRNG so the statistical test gives the same result every run (never flaky).
function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('effective denominator: formula and minimum of 1', () => {
  assert.equal(effectiveDenominator(100, 1), 100);
  assert.equal(effectiveDenominator(100, 4), 25);
  assert.equal(effectiveDenominator(2, 1000), 1);
});

test('probabilities sum to 1 and are valid at many luck values', () => {
  for (const luck of [0.5, 1, 2, 10, 1000, 1e6, 1e9, 1e12]) {
    const table = getProbabilities(AURAS, luck);
    close(sum(table.map((e) => e.probability)), 1, 1e-12);
    for (const e of table) assert.ok(e.probability >= 0 && e.probability <= 1);
  }
});

test('rarest aura gets exactly 1/N at luck 1, including 1 in a billion', () => {
  const table = getProbabilities(AURAS, 1);
  assert.equal(table[0].aura.id, 'genesis');
  close(table[0].probability, 1e-9);
});

test('doubling luck doubles the rarest aura probability', () => {
  const p1 = getProbabilities(AURAS, 1)[0].probability;
  const p2 = getProbabilities(AURAS, 2)[0].probability;
  close(p2 / p1, 2);
});

test('luck cannot push a denominator below 1: rarest becomes certain', () => {
  const table = getProbabilities(AURAS, 1e9);
  assert.equal(table[0].probability, 1);
  assert.equal(table[0].effectiveDenominator, 1);
  assert.equal(rollAura(AURAS, 1e9, () => 0.999999), table[0].aura);
});

test('deterministic picks with a fake random', () => {
  assert.equal(rollAura(AURAS, 1, () => 0).id, 'genesis');         // lowest r hits rarest
  assert.equal(rollAura(AURAS, 1, () => 5e-10).id, 'genesis');     // inside 1-in-1e9
  assert.notEqual(rollAura(AURAS, 1, () => 2e-9).id, 'genesis');   // just outside it
  assert.equal(rollAura(AURAS, 1, () => 0.9999999999).id, 'dust'); // highest r hits fallback
});

test('new auras join the pool automatically; input is not reordered', () => {
  const list = [aura('a', 2), aura('b', 10)];
  const before = list.map((x) => x.id).join();
  const withNew = [...list, aura('c', 1000)];
  assert.equal(getProbabilities(withNew, 1).length, 3);
  assert.equal(getProbabilities(withNew, 1)[0].aura.id, 'c');
  assert.equal(list.map((x) => x.id).join(), before);
});

test('tie in effective denominator: rarest base wins', () => {
  const list = [aura('common', 2), aura('mid', 10), aura('top', 50)];
  const table = getProbabilities(list, 1000); // mid and top both clamp to 1
  assert.equal(table[0].aura.id, 'top');
  assert.equal(table[0].probability, 1);
});

test('bad inputs throw', () => {
  assert.throws(() => getProbabilities([], 1));
  assert.throws(() => getProbabilities(AURAS, 0));
  assert.throws(() => getProbabilities(AURAS, NaN));
});

test('sampling matches the exact probabilities (200k seeded rolls)', () => {
  const list = [aura('a', 2), aura('b', 5), aura('c', 20), aura('d', 100), aura('e', 1000)];
  const luck = 2;
  const n = 200000;
  const random = mulberry32(12345);
  const counts = {};
  for (let i = 0; i < n; i++) { const id = rollAura(list, luck, random).id; counts[id] = (counts[id] ?? 0) + 1; }
  for (const e of getProbabilities(list, luck)) {
    const expected = n * e.probability;
    const sigma = Math.sqrt(n * e.probability * (1 - e.probability));
    const got = counts[e.aura.id] ?? 0;
    assert.ok(Math.abs(got - expected) <= 5 * sigma, `${e.aura.id}: got ${got}, expected ${expected.toFixed(0)} ± ${(5 * sigma).toFixed(0)}`);
  }
});

test('bonus fires AFTER every 10th roll (11, 21, 31), not on it', () => {
  const hits = [];
  for (let r = 1; r <= 31; r++) if (getBonusRoll(r)?.id === 'gold') hits.push(r);
  assert.deepEqual(hits, [11, 21, 31]);
  assert.equal(getBonusRoll(1), null);
  assert.equal(getBonusRoll(10), null);
});

test('bonus list is data-driven: custom bonus, disabled bonus, overlap rule', () => {
  assert.equal(getBonusRoll(4, [{ id: 'a', every: 3, multiplier: 5 }]).id, 'a');
  assert.equal(getBonusRoll(3, [{ id: 'a', every: 3, multiplier: 5 }]), null);
  assert.equal(getBonusRoll(6, [{ id: 'off', every: 0, multiplier: 5 }]), null);
  assert.equal(getBonusRoll(11).id, 'gold');
  assert.equal(getBonusRoll(101).id, 'diamond'); // gold AND diamond fire: higher multiplier wins
  assert.equal(getBonusRoll(111).id, 'gold');
});

test('luck stacks multiplicatively and bonus never changes base luck', () => {
  const p = createPlayer();
  p.luckMultipliers.glove = 1.5;
  p.luckMultipliers.potion = 2;
  assert.equal(getTotalLuck(p, 10), 3);  // no bonus on the 10th
  assert.equal(getTotalLuck(p, 11), 6);  // gold x2
  assert.equal(getTotalLuck(p, 12), 3);  // back to normal
  assert.equal(getTotalLuck(p, 101), 15); // diamond x5
  assert.equal(p.baseLuck, 1);
});

test('performRoll counts rolls and reports which bonus applied', () => {
  const p = createPlayer();
  const ids = [];
  for (let i = 1; i <= 22; i++) { const r = performRoll(p, AURAS, mulberry32(i)); ids.push(r.bonus?.id ?? null); assert.equal(r.rollNumber, i); }
  assert.equal(p.rollCount, 22);
  assert.deepEqual(ids.map((id, i) => id ? i + 1 : null).filter(Boolean), [11, 21]);
  assert.equal(p.baseLuck, 1);
});

test('a failed roll is not counted', () => {
  const p = createPlayer();
  assert.throws(() => performRoll(p, []));
  assert.equal(p.rollCount, 0);
});

test('real content validates; broken content is caught', () => {
  assert.deepEqual(validateContent(AURAS, TIERS), []);
  const bad = [aura('x', 5), aura('x', 1), aura('y', 10, 'nope'), { ...aura('z', 10), name: '' }];
  const errors = validateContent(bad, TIERS).join('\n');
  assert.match(errors, /Duplicate id: x/);
  assert.match(errors, /baseRarity must be >= 2/);
  assert.match(errors, /unknown tier "nope"/);
  assert.match(errors, /z: missing name/);
  assert.match(validateContent([aura('a', 5)], [...TIERS, TIERS[0]]).join(), /Duplicate tier id/);
});