import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SAVE_VERSION, MIGRATIONS, buildSave, parseSave } from '../src/logic/saveData.js';
import { MAX_TIMED_POTION_DURATION_MS } from '../src/data/potions.js';

const NOW = 1_000_000;
const MIN = 60_000;
const HOUR = 60 * MIN;

// A small fake world. The real catalog is built from the data files in main.js.
const POTIONS = {
  luck: { id: 'luck', effect: 'luck', multiplier: 2, durationMs: 10 * MIN },
  once: { id: 'once', effect: 'luck', multiplier: 3, charges: 3 },
};
const GEAR_SLOT = { glove: 'left', ring: 'right' };
const own = (table, key) => (Object.hasOwn(table, key) ? table[key] : undefined);
const AUTO_TIERS = ['common', 'rare', 'epic'];

const catalog = {
  auraKeys: new Set(['common', 'rare', 'epic']),
  slotIds: ['left', 'right'],
  gearSlotOf: (id) => own(GEAR_SLOT, id),
  potionOf: (id) => own(POTIONS, id),
  maxTimedPotionDurationMs: MAX_TIMED_POTION_DURATION_MS,
  biomeIds: new Set(['normal', 'rainy']),
  rotation: { maxDurationMs: 10 * MIN },
  defaultVolume: 0.4,
  normalizeSettings(raw) {
    const s = { autoStore: false, pauseAtTier: 'epic', autoTrash: false, trashUpToTier: 'common', ...raw };
    return {
      autoStore: Boolean(s.autoStore),
      pauseAtTier: AUTO_TIERS.includes(s.pauseAtTier) ? s.pauseAtTier : 'epic',
      autoTrash: Boolean(s.autoTrash),
      trashUpToTier: AUTO_TIERS.includes(s.trashUpToTier) ? s.trashUpToTier : 'common',
    };
  },
};

const goodState = () => ({
  rollCount: 42,
  inv: {
    items: ['common', 'rare', 'common'],
    equipped: 'epic',
    pending: 'rare',
    discovered: { common: 5, rare: 2, epic: 1 },
  },
  gear: { owned: ['ring'], slots: { left: 'glove', right: null } },
  potionStock: { luck: 2 },
  buffs: [{ id: 'luck', expiresAt: NOW + 5 * MIN }, { id: 'once', rollsLeft: 2 }],
  biome: { id: 'rainy', endsAt: NOW + MIN },
  autoRoll: { autoStore: true, pauseAtTier: 'rare', autoTrash: true, trashUpToTier: 'common' },
  sound: { enabled: true, volume: 0.7 },
  effects: { enabled: false },
});

// A stored save as text. `edit(data, doc)` lets a test damage it; `extra` overrides top-level fields.
const saveText = (edit, extra = {}) => {
  const doc = JSON.parse(JSON.stringify(buildSave(goodState(), 7, NOW - 1000)));
  edit?.(doc.data, doc);
  return JSON.stringify({ ...doc, ...extra });
};
const parse = (text, options) => parseSave(text, catalog, NOW, options);
const parseEdited = (edit, extra) => parse(saveText(edit, extra));

// ---------- build and round trip ----------

test('round trip: a good save comes back unchanged, with no warnings', () => {
  const r = parse(JSON.stringify(buildSave(goodState(), 7, NOW)));
  assert.equal(r.ok, true);
  assert.deepEqual(r.state, goodState());
  assert.deepEqual(r.warnings, []);
  assert.equal(r.dropped, 0);
  assert.equal(r.needsBackup, false);
  assert.equal(r.revision, 7);
  assert.equal(r.savedAt, NOW);
  assert.equal(r.migratedFrom, null);
});

test('buildSave: version, copies instead of references, and only the listed fields', () => {
  const state = goodState();
  state.extra = 'not saved';
  state.inv.capacity = 20;
  const save = buildSave(state, 3, NOW);
  assert.equal(save.version, SAVE_VERSION);
  assert.equal(save.revision, 3);
  state.inv.items.push('epic');
  state.buffs[0].expiresAt = 0;
  state.gear.slots.left = null;
  state.potionStock.luck = 99;
  assert.deepEqual(save.data.inv.items, ['common', 'rare', 'common']);
  assert.equal(save.data.buffs[0].expiresAt, NOW + 5 * MIN);
  assert.equal(save.data.gear.slots.left, 'glove');
  assert.equal(save.data.potionStock.luck, 2);
  assert.equal('extra' in save.data, false);
  assert.equal('capacity' in save.data.inv, false);
});

test('buildSave: a null biome is allowed', () => {
  const state = goodState();
  state.biome = null;
  assert.equal(buildSave(state, 1, NOW).data.biome, null);
});

test('stacked timed buff: saving and loading preserves its absolute expiry', () => {
  const state = goodState();
  state.buffs = [{ id: 'luck', expiresAt: NOW + 30 * MIN }];
  const r = parse(JSON.stringify(buildSave(state, 7, NOW)));
  assert.equal(r.ok, true);
  assert.deepEqual(r.state.buffs, state.buffs);
  assert.deepEqual(r.warnings, []);
});

// ---------- corrupt and newer ----------

test('corrupt: broken text, wrong top-level shape, bad version, missing data', () => {
  for (const raw of [undefined, null, 5, true, '', '{', 'null', '[]', '"x"', '{}']) {
    const r = parse(raw);
    assert.equal(r.ok, false, `raw: ${String(raw)}`);
    assert.equal(r.reason, 'corrupt', `raw: ${String(raw)}`);
  }
  for (const version of [0, -1, 1.5, '1', null]) {
    assert.equal(parseEdited(null, { version }).reason, 'corrupt', `version: ${version}`);
  }
  assert.equal(parseEdited(null, { version: undefined }).reason, 'corrupt');
  for (const data of [undefined, null, [], 'x', 5]) {
    assert.equal(parseEdited(null, { data }).reason, 'corrupt', `data: ${JSON.stringify(data)}`);
  }
});

test('newer version: refused and reported, never partly loaded', () => {
  const r = parseEdited(null, { version: SAVE_VERSION + 1 });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'newer-version');
  assert.equal(r.version, SAVE_VERSION + 1);
});

// ---------- migrations (fake, until a real v2 exists) ----------

test('migrations: the real list is empty and a current save needs none', () => {
  assert.deepEqual(MIGRATIONS, {});
  assert.equal(parseEdited(null).migratedFrom, null);
});

test('migrations: run in order from the saved version up to the current one', () => {
  const migrations = {
    1: (d) => ({ ...d, rollCount: d.rolls }),                          // v1 -> v2 renames a field
    2: (d) => ({ ...d, sound: { enabled: true, volume: 0.9 } }),       // v2 -> v3 adds a section
  };
  const text = JSON.stringify({ version: 1, revision: 4, savedAt: 1, data: { rolls: 12 } });
  const r = parse(text, { version: 3, migrations });
  assert.equal(r.ok, true);
  assert.equal(r.migratedFrom, 1);
  assert.equal(r.state.rollCount, 12);
  assert.deepEqual(r.state.sound, { enabled: true, volume: 0.9 });
  assert.deepEqual(r.warnings, []);
});

test('migrations: a save already at the newest version skips them', () => {
  const migrations = { 1: () => { throw new Error('must not run'); }, 2: () => { throw new Error('must not run'); } };
  const r = parse(saveText(null, { version: 3 }), { version: 3, migrations });
  assert.equal(r.ok, true);
  assert.equal(r.migratedFrom, null);
});

test('migrations: a missing, throwing or empty step is a corrupt save', () => {
  const text = saveText(null, { version: 1 });
  assert.equal(parse(text, { version: 3, migrations: { 1: (d) => d } }).reason, 'corrupt'); // step 2 missing
  assert.equal(parse(text, { version: 2, migrations: { 1: () => { throw new Error('boom'); } } }).reason, 'corrupt');
  assert.equal(parse(text, { version: 2, migrations: { 1: () => null } }).reason, 'corrupt');
});

// ---------- missing and wrong-type sections ----------

test('missing sections get defaults silently (no warning, no backup)', () => {
  const r = parse(JSON.stringify({ version: 1, revision: 2, data: {} }));
  assert.equal(r.ok, true);
  assert.deepEqual(r.state, {
    rollCount: 0,
    inv: { items: [], equipped: null, pending: null, discovered: {} },
    gear: { owned: [], slots: { left: null, right: null } },
    potionStock: {},
    buffs: [],
    biome: null,
    autoRoll: { autoStore: false, pauseAtTier: 'epic', autoTrash: false, trashUpToTier: 'common' },
    sound: { enabled: false, volume: 0.4 },
    effects: { enabled: true },
  });
  assert.deepEqual(r.warnings, []);
  assert.equal(r.needsBackup, false);
  assert.equal(r.savedAt, null);
});

test('a section of the wrong type is reset with one warning and a backup', () => {
  for (const key of ['inv', 'gear', 'potionStock', 'buffs', 'biome', 'autoRoll', 'sound', 'effects']) {
    const r = parseEdited((data) => { data[key] = 5; });
    assert.equal(r.ok, true, key);
    assert.equal(r.warnings.length >= 1, true, key);
    assert.equal(r.warnings[0].startsWith(key), true, `${key}: ${r.warnings[0]}`);
    assert.equal(r.needsBackup, true, key);
  }
});

test('rollCount and revision: invalid values reset to 0 with a warning', () => {
  for (const bad of [-1, 1.5, '5', null, 1e300]) {
    const r = parseEdited((data) => { data.rollCount = bad; });
    assert.equal(r.state.rollCount, 0, String(bad));
    assert.equal(r.needsBackup, true, String(bad));
  }
  const r = parseEdited(null, { revision: 'x' });
  assert.equal(r.revision, 0);
  assert.equal(r.needsBackup, true);
});

// ---------- inventory and collection ----------

test('inventory: unknown Aura ids are dropped from every field and counted', () => {
  const r = parseEdited((data) => {
    data.inv = {
      items: ['common', 'ghost', 7],
      equipped: 'ghost',
      pending: 'ghost',
      discovered: { common: 3, ghost: 2, rare: 0, epic: 'x' },
    };
  });
  assert.deepEqual(r.state.inv, { items: ['common'], equipped: null, pending: null, discovered: { common: 3 } });
  assert.equal(r.dropped, 7); // 2 items + equipped + pending + 3 discovered entries
  assert.equal(r.needsBackup, true);
});

test('inventory: a held Aura missing from the Index is restored as discovered', () => {
  const r = parseEdited((data) => {
    data.inv = { items: ['rare'], equipped: 'epic', pending: null, discovered: {} };
  });
  assert.deepEqual(r.state.inv.discovered, { rare: 1, epic: 1 });
  assert.equal(r.dropped, 0);
  assert.equal(r.needsBackup, true);
});

test('inventory: more items than any capacity are kept (nothing is deleted for size)', () => {
  const items = Array.from({ length: 500 }, () => 'common');
  const r = parseEdited((data) => { data.inv.items = items; });
  assert.equal(r.state.inv.items.length, 500);
});

// ---------- gear ----------

test('gear: unknown and duplicate items are removed, equipped wins over the bag', () => {
  const r = parseEdited((data) => {
    data.gear = { owned: ['ring', 'ring', 'sword', 'glove'], slots: { left: 'glove', right: 'glove' } };
  });
  assert.deepEqual(r.state.gear, { owned: ['ring'], slots: { left: 'glove', right: null } });
  assert.equal(r.dropped, 4); // right: glove (duplicate), ring (duplicate), sword, glove (already equipped)
  assert.equal(r.needsBackup, true);
});

test('gear: a real item in a wrong or removed slot goes to the bag, not the bin', () => {
  const wrong = parseEdited((data) => { data.gear = { owned: ['ring'], slots: { right: 'glove' } }; });
  assert.deepEqual(wrong.state.gear, { owned: ['ring', 'glove'], slots: { left: null, right: null } });
  assert.equal(wrong.dropped, 0);
  assert.equal(wrong.needsBackup, true);
  const removed = parseEdited((data) => { data.gear = { owned: [], slots: { hat: 'glove' } }; });
  assert.deepEqual(removed.state.gear.owned, ['glove']);
});

// ---------- potions and buffs ----------

test('potion stock: unknown ids and bad counts are dropped, an empty stack is silent', () => {
  const r = parseEdited((data) => { data.potionStock = { luck: 2, once: 0, ghost: 3 }; });
  assert.deepEqual(r.state.potionStock, { luck: 2 });
  assert.equal(r.dropped, 1);
  for (const bad of [-1, 1.5, '3', null]) {
    const x = parseEdited((data) => { data.potionStock = { luck: bad }; });
    assert.deepEqual(x.state.potionStock, {}, String(bad));
    assert.equal(x.needsBackup, true, String(bad));
  }
});

test('buffs: expired and spent buffs vanish silently', () => {
  const r = parseEdited((data) => {
    data.buffs = [{ id: 'luck', expiresAt: NOW }, { id: 'once', rollsLeft: 0 }]; // expiresAt == now is already over
  });
  assert.deepEqual(r.state.buffs, []);
  assert.deepEqual(r.warnings, []);
  assert.equal(r.needsBackup, false);
});

test('buffs: timers are kept up to the configured cap and longer ones are shortened', () => {
  const r = parseEdited((data) => {
    data.buffs = [
      { id: 'luck', expiresAt: NOW + HOUR },
      { id: 'once', rollsLeft: 99 },
    ];
  });
  assert.deepEqual(r.state.buffs, [{ id: 'luck', expiresAt: NOW + MAX_TIMED_POTION_DURATION_MS }, { id: 'once', rollsLeft: 3 }]);
  assert.equal(r.warnings.length, 1);
  assert.equal(r.needsBackup, true);
});

test('buffs: a higher configured cap allows longer active timers without changing save format', () => {
  const maxDuration = 2 * HOUR;
  const text = saveText((data) => {
    data.buffs = [{ id: 'luck', expiresAt: NOW + 90 * MIN }];
  });
  const r = parseSave(text, { ...catalog, maxTimedPotionDurationMs: maxDuration }, NOW);
  assert.deepEqual(r.state.buffs, [{ id: 'luck', expiresAt: NOW + 90 * MIN }]);
  assert.deepEqual(r.warnings, []);
});

test('buffs: wrong type, unknown, bad count, duplicate and junk entries are removed', () => {
  const r = parseEdited((data) => {
    data.buffs = [
      { id: 'luck', rollsLeft: 2 },            // timed potion without a timer
      { id: 'ghost', expiresAt: NOW + 1000 },  // unknown potion
      { id: 'once', rollsLeft: 1.5 },          // not a whole number
      { id: 'luck', expiresAt: NOW + 1000 },   // the one that stays
      { id: 'luck', expiresAt: NOW + 2000 },   // duplicate
      'junk',
      null,
    ];
  });
  assert.deepEqual(r.state.buffs, [{ id: 'luck', expiresAt: NOW + 1000 }]);
  assert.equal(r.dropped, 6);
});

// ---------- biome ----------

test('biome: a valid one is kept, and an expired one is kept untouched (the game replaces it)', () => {
  assert.deepEqual(parseEdited(null).state.biome, { id: 'rainy', endsAt: NOW + MIN });
  const expired = parseEdited((data) => { data.biome = { id: 'rainy', endsAt: NOW - 5 }; });
  assert.deepEqual(expired.state.biome, { id: 'rainy', endsAt: NOW - 5 });
  assert.deepEqual(expired.warnings, []);
  for (const missing of [undefined, null]) {
    const r = parseEdited((data) => { data.biome = missing; });
    assert.equal(r.state.biome, null);
    assert.deepEqual(r.warnings, []);
  }
});

test('biome: unknown id or bad shape is dropped, a far-future end is shortened', () => {
  for (const bad of [{ id: 'ghost', endsAt: NOW + 1 }, { id: 'rainy' }, { id: 'rainy', endsAt: 'soon' }, 'x']) {
    const r = parseEdited((data) => { data.biome = bad; });
    assert.equal(r.state.biome, null, JSON.stringify(bad));
    assert.equal(r.needsBackup, true, JSON.stringify(bad));
  }
  const far = parseEdited((data) => { data.biome = { id: 'rainy', endsAt: NOW + 5 * HOUR }; });
  assert.deepEqual(far.state.biome, { id: 'rainy', endsAt: NOW + 10 * MIN });
  assert.equal(far.needsBackup, true);
});

// ---------- settings ----------

test('Auto-Roll settings: bad values are normalized with a warning, partial ones are fine', () => {
  const bad = parseEdited((data) => { data.autoRoll = { pauseAtTier: 'nonsense' }; });
  assert.equal(bad.state.autoRoll.pauseAtTier, 'epic');
  assert.equal(bad.needsBackup, true);
  const notBool = parseEdited((data) => { data.autoRoll = { autoStore: 'yes' }; });
  assert.equal(notBool.state.autoRoll.autoStore, true);
  assert.equal(notBool.needsBackup, true);
  const partial = parseEdited((data) => { data.autoRoll = { autoStore: true, futureField: 1 }; });
  assert.equal(partial.state.autoRoll.autoStore, true);
  assert.deepEqual(partial.warnings, []);
});

test('sound and effects: out-of-range and wrong-type values are repaired', () => {
  const loud = parseEdited((data) => { data.sound = { enabled: true, volume: 5 }; });
  assert.deepEqual(loud.state.sound, { enabled: true, volume: 1 });
  const quiet = parseEdited((data) => { data.sound = { volume: -1 }; });
  assert.equal(quiet.state.sound.volume, 0);
  const text = parseEdited((data) => { data.sound = { enabled: 'yes', volume: 'loud' }; });
  assert.deepEqual(text.state.sound, { enabled: false, volume: 0.4 });
  assert.equal(text.warnings.length, 2);
  const fx = parseEdited((data) => { data.effects = { enabled: 'no' }; });
  assert.deepEqual(fx.state.effects, { enabled: true });
  assert.equal(fx.needsBackup, true);
});

// ---------- safety ----------

test('a hand-edited save with __proto__ keys cannot pollute anything', () => {
  const text = '{"version":1,"revision":1,"data":{"inv":{"discovered":{"__proto__":{"polluted":true},"common":1}},"potionStock":{"__proto__":5}}}';
  const r = parse(text);
  assert.equal(r.ok, true);
  assert.equal({}.polluted, undefined);
  assert.deepEqual(r.state.inv.discovered, { common: 1 });
  assert.deepEqual(r.state.potionStock, {});
  assert.equal(r.needsBackup, true);
});