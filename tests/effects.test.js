import test from 'node:test';
import assert from 'node:assert/strict';
import { TIERS } from '../src/data/tiers.js';
import { REVEALS, SHORT_REVEAL } from '../src/data/effects.js';
import { chooseReveal } from '../src/ui/effects.js';

const STYLES = ['none', 'pop', 'pop-glow', 'short', 'cinematic'];
const byOrder = [...TIERS].sort((a, b) => a.order - b.order);

test('every tier has a valid reveal entry, and no entry names a missing tier', () => {
  for (const t of TIERS) assert.ok(STYLES.includes(REVEALS[t.id]?.style), `tier ${t.id}`);
  for (const id of Object.keys(REVEALS)) assert.ok(TIERS.some((t) => t.id === id), `unknown tier ${id}`);
});

test('cinematic priorities are positive and rise with tier order', () => {
  const cine = byOrder.map((t) => REVEALS[t.id]).filter((r) => r.style === 'cinematic');
  assert.ok(cine.length > 0);
  cine.forEach((r, i) => {
    assert.ok(r.priority > 0);
    if (i > 0) assert.ok(r.priority > cine[i - 1].priority);
  });
});

test('manual and stopped play the cinematic when nothing is on screen', () => {
  assert.equal(chooseReveal('epic', 'manual', 0), REVEALS.epic);
  assert.equal(chooseReveal('mythic', 'stopped', 0), REVEALS.mythic);
});

test('Auto-Roll still running never gets a cinematic', () => {
  for (const id of ['epic', 'legendary', 'mythic']) assert.equal(chooseReveal(id, 'auto', 0), SHORT_REVEAL);
});

test('a lower-priority cinematic is downgraded while a higher one plays', () => {
  assert.equal(chooseReveal('epic', 'manual', REVEALS.legendary.priority), SHORT_REVEAL);
  assert.equal(chooseReveal('legendary', 'stopped', REVEALS.mythic.priority), SHORT_REVEAL);
});

test('equal or higher priority may replace the current cinematic', () => {
  assert.equal(chooseReveal('epic', 'manual', REVEALS.epic.priority), REVEALS.epic);
  assert.equal(chooseReveal('mythic', 'manual', REVEALS.epic.priority), REVEALS.mythic);
});

test('non-cinematic tiers ignore the active priority', () => {
  assert.equal(chooseReveal('rare', 'manual', 99), REVEALS.rare);
  assert.equal(chooseReveal('common', 'auto', 99), REVEALS.common.auto);
});

test('unknown tier plays nothing and unknown mode is never cinematic', () => {
  assert.equal(chooseReveal('nope', 'manual', 0).style, 'none');
  assert.equal(chooseReveal('mythic', 'weird', 0), SHORT_REVEAL);
});

test('manual strength rises: common < uncommon < rare', () => {
  const { common, uncommon, rare } = REVEALS;
  assert.ok(common.ms < uncommon.ms && uncommon.ms < rare.ms);
  assert.ok(1 - common.from < 1 - uncommon.from); // deeper pop = stronger
  assert.equal(common.style, 'pop');
  assert.equal(uncommon.style, 'pop-glow'); // only uncommon (and up) gets a glow
});

test('Auto-Roll strength rises: common < uncommon < rare, and stays lighter than manual', () => {
  const c = chooseReveal('common', 'auto'), u = chooseReveal('uncommon', 'auto'), r = chooseReveal('rare', 'auto');
  assert.ok(c.ms < u.ms && u.ms < r.ms);
  assert.ok(1 - c.from < 1 - u.from);
  assert.ok(c.ms < REVEALS.common.ms && u.ms < REVEALS.uncommon.ms);
});

test('no tier plays a glow or cinematic look while Auto-Roll runs, except the short reveal for rare and up', () => {
  for (const t of TIERS) {
    const r = chooseReveal(t.id, 'auto');
    assert.ok(!['pop-glow', 'cinematic'].includes(r.style), `tier ${t.id}`);
    if (t.id === 'common' || t.id === 'uncommon') assert.equal(r.style, 'pop');
  }
});

test('every auto look uses a valid non-cinematic style and the first tiers define one', () => {
  for (const [id, r] of Object.entries(REVEALS)) {
    if (!r.auto) continue;
    assert.ok(STYLES.includes(r.auto.style) && r.auto.style !== 'cinematic' && r.auto.style !== 'pop-glow', id);
    assert.ok(r.auto.ms > 0, id);
  }
  assert.ok(REVEALS.common.auto && REVEALS.uncommon.auto);
});