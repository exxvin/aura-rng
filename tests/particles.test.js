import test from 'node:test';
import assert from 'node:assert/strict';
import {
  roomLeft, wrap, asLayers, focusFactor, addBurst, spawnWeather, spawnWeatherLayers, stepParticles,
} from '../src/ui/particles.js';
import { REVEALS, WEATHER, PARTICLE_CAP, WEATHER_OUTSIDE } from '../src/data/effects.js';
import { TIERS } from '../src/data/tiers.js';
import { BIOMES } from '../src/data/biomes.js';

const SIZE = { w: 1000, h: 600 };
const ORIGIN = { x: 0, y: 0 };
const allLayers = Object.values(WEATHER).flatMap(asLayers);
const weatherTotal = (row) => asLayers(row).reduce((sum, l) => sum + l.count, 0);

// Small seeded random, so every test run sees the same numbers.
function seeded(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Runs one burst to the end. Returns how far it spread and how long it lived.
function runBurst(cfg) {
  let ps = [];
  addBurst(ps, cfg, ORIGIN, seeded(7), '#fff', 1000);
  let reach = 0;
  let ms = 0;
  while (ps.length && ms < 10000) {
    ps = stepParticles(ps, 16, SIZE);
    for (const p of ps) reach = Math.max(reach, Math.hypot(p.x, p.y));
    ms += 16;
  }
  return { reach, ms };
}

test('roomLeft never goes below zero', () => {
  assert.equal(roomLeft(new Array(10), 200), 190);
  assert.equal(roomLeft(new Array(250), 200), 0);
});

test('addBurst makes cfg.count particles at the origin in the given color', () => {
  const ps = [];
  const added = addBurst(ps, REVEALS.rare.burst, { x: 5, y: 9 }, seeded(1), '#ff00ff');
  assert.equal(added, REVEALS.rare.burst.count);
  assert.ok(ps.every((p) => p.x === 5 && p.y === 9 && p.color === '#ff00ff' && p.kind === 'burst'));
});

test('addBurst is trimmed to the room under the cap', () => {
  const ps = new Array(190).fill({ kind: 'weather' });
  assert.equal(addBurst(ps, REVEALS.mythic.burst, ORIGIN, seeded(1), '#fff'), 10);
  assert.equal(ps.length, PARTICLE_CAP);
  assert.equal(addBurst(ps, REVEALS.mythic.burst, ORIGIN, seeded(1), '#fff'), 0);
  assert.equal(ps.length, PARTICLE_CAP);
});

test('a mythic burst spreads wider and lives longer than a rare one', () => {
  const rare = runBurst(REVEALS.rare.burst);
  const mythic = runBurst(REVEALS.mythic.burst);
  assert.ok(mythic.reach > rare.reach * 2, `reach ${mythic.reach} vs ${rare.reach}`);
  assert.ok(mythic.ms > rare.ms);
});

test('burst particles expire and slow down', () => {
  const ps = [];
  addBurst(ps, REVEALS.epic.burst, ORIGIN, seeded(3), '#fff');
  const before = Math.hypot(ps[0].vx, ps[0].vy);
  const after1 = stepParticles(ps, 100, SIZE);
  assert.ok(Math.hypot(after1[0].vx, after1[0].vy) < before);
  assert.equal(stepParticles(after1, 5000, SIZE).length, 0);
});

test('asLayers accepts one layer, a list of layers, or nothing', () => {
  assert.deepEqual(asLayers(undefined), []);
  assert.equal(asLayers(WEATHER.rainy).length, 1);
  assert.equal(asLayers(WEATHER.starfall).length, 2);
});

test('every weather layer stays inside its data ranges', () => {
  for (const cfg of allLayers) {
    const ps = spawnWeather(cfg, SIZE, seeded(5));
    assert.equal(ps.length, cfg.count);
    for (const p of ps) {
      assert.ok(p.vx >= cfg.vx[0] && p.vx <= cfg.vx[1]);
      assert.ok(p.vy >= cfg.vy[0] && p.vy <= cfg.vy[1]);
      assert.ok(p.alpha >= cfg.alpha[0] && p.alpha <= cfg.alpha[1]);
    }
  }
});

test('a layered biome spawns every layer, trimmed by max', () => {
  const all = spawnWeatherLayers(WEATHER.corruption, SIZE, seeded(4));
  assert.equal(all.length, weatherTotal(WEATHER.corruption));
  assert.deepEqual(new Set(all.map((p) => p.shape)), new Set(['blob', 'glow']));
  assert.equal(spawnWeatherLayers(WEATHER.corruption, SIZE, seeded(4), 5).length, 5);
  assert.equal(spawnWeatherLayers(WEATHER.corruption, SIZE, seeded(4), 0).length, 0);
  assert.equal(spawnWeatherLayers(undefined, SIZE, seeded(4)).length, 0);
});

test('weather never expires and wraps around the screen', () => {
  let ps = spawnWeatherLayers(WEATHER.windy, SIZE, seeded(2));
  const n = ps.length;
  for (let i = 0; i < 300; i++) ps = stepParticles(ps, 40, SIZE);
  assert.equal(ps.length, n);
  assert.ok(ps.every((p) => p.x >= -150 && p.x < SIZE.w + 150 && p.y >= -150 && p.y < SIZE.h + 150));
});

test('wrap handles values on both sides', () => {
  assert.equal(wrap(10, 100, 0), 10);
  assert.equal(wrap(105, 100, 0), 5);
  assert.equal(wrap(-5, 100, 0), 95);
});

test('focusFactor is full strength inside the central panel and weaker outside', () => {
  const rect = { left: 100, right: 500, top: 50, bottom: 400 };
  assert.equal(focusFactor({ x: 200, y: 100 }, rect), 1);
  assert.equal(focusFactor({ x: 50, y: 100 }, rect), WEATHER_OUTSIDE);
  assert.equal(focusFactor({ x: 50, y: 100 }, null), 1);
  assert.ok(WEATHER_OUTSIDE > 0 && WEATHER_OUTSIDE < 1);
});

test('every weather row belongs to a real biome and Normal has none', () => {
  const ids = new Set(BIOMES.map((b) => b.id));
  for (const id of Object.keys(WEATHER)) assert.ok(ids.has(id), `unknown biome ${id}`);
  assert.equal(WEATHER.normal, undefined);
});

test('weather stays subtle, readable and blob-safe', () => {
  for (const [id, row] of Object.entries(WEATHER)) {
    assert.ok(weatherTotal(row) <= 40, `${id} has ${weatherTotal(row)} particles`);
  }
  for (const l of allLayers) {
    assert.ok(l.alpha[1] <= 0.8 && l.alpha[0] >= 0.05, 'alpha out of range');
    assert.match(l.color, /^#[0-9a-f]{6}$/i); // blobs append "00" to this
  }
});

test('weather plus the largest burst fits under the cap', () => {
  const weather = Math.max(...Object.values(WEATHER).map(weatherTotal));
  const burst = Math.max(...Object.values(REVEALS).map((r) => r.burst?.count ?? 0));
  assert.ok(weather + burst <= PARTICLE_CAP);
});

test('burst power only goes up with tier order', () => {
  const rows = [...TIERS]
    .sort((a, b) => a.order - b.order)
    .map((t) => REVEALS[t.id]?.burst)
    .filter(Boolean);
  assert.ok(rows.length >= 2);
  for (let i = 1; i < rows.length; i++) {
    assert.ok(rows[i].speed >= rows[i - 1].speed);
    assert.ok(rows[i].life >= rows[i - 1].life);
    assert.ok(rows[i].count >= rows[i - 1].count);
  }
});