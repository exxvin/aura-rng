import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SAVE_KEY, BACKUP_KEY, BACKUP_PREV_KEY, createSaver, getBrowserStorage,
} from '../src/save.js';
import { SAVE_VERSION, buildSave } from '../src/logic/saveData.js';

const NOW = 1_000_000;

const catalog = {
  auraKeys: new Set(['common', 'rare']),
  slotIds: ['left', 'right'],
  gearSlotOf: () => undefined,
  potionOf: () => undefined,
  biomeIds: new Set(['normal']),
  rotation: { maxDurationMs: 600_000 },
  defaultVolume: 0.4,
  normalizeSettings: (raw) => ({
    autoStore: false, pauseAtTier: 'epic', autoTrash: false, trashUpToTier: 'common', ...raw,
  }),
};

const makeState = () => ({
  rollCount: 1,
  inv: { items: ['common'], equipped: null, pending: null, discovered: { common: 1 } },
  gear: { owned: [], slots: { left: null, right: null } },
  potionStock: {},
  buffs: [],
  biome: null,
  autoRoll: { autoStore: false, pauseAtTier: 'epic', autoTrash: false, trashUpToTier: 'common' },
  sound: { enabled: false, volume: 0.4 },
  effects: { enabled: true },
});

// A stored save as text, at a given revision.
const saved = (revision, edit) => {
  const doc = JSON.parse(JSON.stringify(buildSave(makeState(), revision, NOW)));
  edit?.(doc);
  return JSON.stringify(doc);
};

function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  const s = {
    data, writes: 0, failWrites: false, failReads: false, failRemove: false, failKeys: new Set(),
    getItem(k) { if (s.failReads) throw new Error('blocked'); return data.has(k) ? data.get(k) : null; },
    setItem(k, v) {
      if (s.failWrites || s.failKeys.has(k)) throw new Error('quota');
      data.set(k, String(v));
      s.writes++;
    },
    removeItem(k) { if (s.failRemove) throw new Error('blocked'); data.delete(k); },
  };
  return s;
}

// Timers that only run when the test says so.
function fakeClock() {
  let nextId = 1;
  const timers = new Map();
  return {
    timers,
    setTimer(fn) { const id = nextId++; timers.set(id, fn); return id; },
    clearTimer(id) { timers.delete(id); },
    get pending() { return timers.size; },
    fire() { const all = [...timers.values()]; timers.clear(); all.forEach((fn) => fn()); },
  };
}

function setup(initial = {}, overrides = {}) {
  const storage = fakeStorage(initial);
  const clock = fakeClock();
  const events = [];
  const state = makeState();
  const saver = createSaver({
    storage, catalog, build: () => state, now: () => NOW,
    setTimer: clock.setTimer, clearTimer: clock.clearTimer,
    notify: (code, detail) => events.push({ code, detail }),
    ...overrides,
  });
  const codes = () => events.map((e) => e.code);
  const stored = () => JSON.parse(storage.data.get(SAVE_KEY));
  return { storage, clock, events, state, saver, codes, stored };
}

// ---------- load ----------

test('load: no save means start fresh, quietly', () => {
  const t = setup();
  const r = t.saver.load();
  assert.equal(r.status, 'empty');
  assert.equal(r.state, null);
  assert.deepEqual(t.events, []);
  assert.equal(t.saver.isLocked(), false);
  assert.equal(t.storage.writes, 0);
});

test('load: a good save returns its state, with no notice and no backup', () => {
  const t = setup({ [SAVE_KEY]: saved(5) });
  const r = t.saver.load();
  assert.equal(r.status, 'ok');
  assert.deepEqual(r.state, makeState());
  assert.deepEqual(t.events, []);
  assert.equal(t.storage.data.has(BACKUP_KEY), false);
});

test('load: unusable storage runs the game without saving', () => {
  const none = setup({}, { storage: null });
  assert.equal(none.saver.load().status, 'unavailable');
  assert.equal(none.saver.isLocked(), true);
  none.saver.schedule();
  none.saver.flush(); // must not throw
  assert.deepEqual(none.codes(), ['unavailable']);

  const blocked = setup();
  blocked.storage.failReads = true;
  assert.equal(blocked.saver.load().status, 'unavailable');
  assert.equal(blocked.saver.isLocked(), true);
});

test('load: getBrowserStorage gives null where there is no localStorage', () => {
  assert.equal(getBrowserStorage(), null); // Node has no window
});

// ---------- corrupt, repaired, newer ----------

test('corrupt save: backed up untouched, game starts fresh, first save replaces it', () => {
  const t = setup({ [SAVE_KEY]: 'garbage{' });
  const r = t.saver.load();
  assert.equal(r.status, 'corrupt');
  assert.equal(r.state, null);
  assert.equal(t.storage.data.get(BACKUP_KEY), 'garbage{');
  assert.equal(t.storage.data.get(SAVE_KEY), 'garbage{'); // not deleted yet
  assert.deepEqual(t.codes(), ['corrupt']);
  assert.equal(t.saver.isLocked(), false);

  t.saver.schedule();
  t.clock.fire();
  assert.equal(t.stored().revision, 1);
  assert.equal(t.storage.data.get(BACKUP_KEY), 'garbage{'); // the backup stays
});

test('corrupt save that is valid JSON with a high revision can still be saved over', () => {
  const t = setup({ [SAVE_KEY]: JSON.stringify({ version: 1, revision: 9, data: 5 }) });
  assert.equal(t.saver.load().status, 'corrupt');
  t.saver.schedule();
  t.clock.fire();
  assert.equal(t.stored().revision, 10);
  assert.equal(t.saver.isLocked(), false);
});

test('repaired save: state is returned, the ORIGINAL text is backed up first, notice says how much', () => {
  const original = saved(5, (doc) => { doc.data.inv.items.push('ghost'); });
  const t = setup({ [SAVE_KEY]: original });
  const r = t.saver.load();
  assert.equal(r.status, 'repaired');
  assert.deepEqual(r.state.inv.items, ['common']);
  assert.equal(r.dropped, 1);
  assert.equal(t.storage.data.get(BACKUP_KEY), original);
  assert.equal(t.storage.data.get(SAVE_KEY), original); // unchanged until the first normal save
  assert.equal(t.events[0].code, 'repaired');
  assert.equal(t.events[0].detail.dropped, 1);
  assert.equal(t.saver.isLocked(), false);
});

test('newer-version save: not loaded, never overwritten, saving is off', () => {
  const future = saved(5, (doc) => { doc.version = SAVE_VERSION + 1; });
  const t = setup({ [SAVE_KEY]: future });
  const r = t.saver.load();
  assert.equal(r.status, 'newer-version');
  assert.equal(r.state, null);
  assert.equal(t.saver.isLocked(), true);
  t.saver.schedule();
  t.clock.fire();
  t.saver.flush();
  assert.equal(t.storage.writes, 0);
  assert.equal(t.storage.data.get(SAVE_KEY), future);
  assert.deepEqual(t.codes(), ['newer-version']);
});

// ---------- backup rules ----------

test('backup: loading the same damaged save again does not duplicate or rotate it', () => {
  const t = setup({ [SAVE_KEY]: 'bad1' });
  t.saver.load();
  const again = createSaver({ storage: t.storage, catalog, build: () => t.state, now: () => NOW });
  again.load();
  assert.equal(t.storage.data.get(BACKUP_KEY), 'bad1');
  assert.equal(t.storage.data.has(BACKUP_PREV_KEY), false);
});

test('backup: a different damaged save moves the old backup to the "prev" key, not the bin', () => {
  const t = setup({ [SAVE_KEY]: 'bad2', [BACKUP_KEY]: 'bad1' });
  t.saver.load();
  assert.equal(t.storage.data.get(BACKUP_KEY), 'bad2');
  assert.equal(t.storage.data.get(BACKUP_PREV_KEY), 'bad1');
});

test('backup: if it cannot be written, saving turns off and the damaged save is left alone', () => {
  for (const original of ['bad{', saved(5, (doc) => { doc.data.inv.items.push('ghost'); })]) {
    const t = setup({ [SAVE_KEY]: original });
    t.storage.failKeys.add(BACKUP_KEY);
    t.saver.load();
    assert.deepEqual(t.codes(), ['backup-failed']);
    assert.equal(t.saver.isLocked(), true);
    t.saver.schedule();
    t.clock.fire();
    assert.equal(t.storage.data.get(SAVE_KEY), original);
  }
});

// ---------- throttle and flush ----------

test('throttle: many changes in one window make one timer and one write with the LATEST state', () => {
  const t = setup();
  t.saver.load();
  t.saver.schedule();
  t.state.rollCount = 2;
  t.saver.schedule();
  t.state.rollCount = 3;
  t.saver.schedule();
  assert.equal(t.clock.pending, 1);
  assert.equal(t.storage.writes, 0);
  t.state.rollCount = 4; // changed after the last schedule, before the timer fires
  t.clock.fire();
  assert.equal(t.storage.writes, 1);
  assert.equal(t.stored().data.rollCount, 4);
  assert.equal(t.stored().revision, 1);
});

test('throttle: after a write, the next change starts a new timer and a new revision', () => {
  const t = setup({ [SAVE_KEY]: saved(5) });
  t.saver.load();
  t.saver.schedule();
  t.clock.fire();
  t.saver.schedule();
  assert.equal(t.clock.pending, 1);
  t.clock.fire();
  assert.equal(t.storage.writes, 2);
  assert.equal(t.stored().revision, 7);
});

test('flush: writes once, clears the pending timer, and a late timer does nothing', () => {
  const t = setup();
  t.saver.load();
  t.saver.schedule();
  const lateTimer = [...t.clock.timers.values()][0];
  t.state.rollCount = 9;
  t.saver.flush();
  assert.equal(t.clock.pending, 0);
  assert.equal(t.storage.writes, 1);
  assert.equal(t.stored().data.rollCount, 9);
  lateTimer(); // pretend the timer fired anyway
  t.saver.flush();
  assert.equal(t.storage.writes, 1);
});

test('flush: an idle tab (nothing changed) never writes', () => {
  const t = setup({ [SAVE_KEY]: saved(5) });
  t.saver.load();
  t.saver.flush();
  t.saver.flush();
  assert.equal(t.storage.writes, 0);
});

// ---------- failed writes ----------

test('write failure: said once, retried on the next change, and "write-ok" when it works again', () => {
  const t = setup();
  t.saver.load();
  t.storage.failWrites = true;
  t.saver.schedule();
  t.clock.fire();
  t.saver.schedule();
  t.clock.fire();
  assert.deepEqual(t.codes(), ['write-failed']); // not repeated
  assert.equal(t.saver.isLocked(), false);
  t.state.rollCount = 7;
  t.storage.failWrites = false;
  t.saver.flush(); // dirty stayed true, so this retries
  assert.equal(t.stored().data.rollCount, 7);
  assert.deepEqual(t.codes(), ['write-failed', 'write-ok']);
});

test('write failure: a state-building bug is reported, not thrown', () => {
  const t = setup({}, { build: () => { throw new Error('bug'); } });
  t.saver.load();
  t.saver.schedule();
  assert.doesNotThrow(() => t.clock.fire());
  assert.doesNotThrow(() => t.saver.flush());
  assert.deepEqual(t.codes(), ['write-failed']);
  assert.equal(t.storage.writes, 0);
});

// ---------- other tabs ----------

test('other tab wrote a newer revision: this tab stops saving and says so', () => {
  const t = setup({ [SAVE_KEY]: saved(5) });
  t.saver.load();
  const theirs = saved(6, (doc) => { doc.data.rollCount = 99; });
  t.storage.data.set(SAVE_KEY, theirs);
  t.saver.schedule();
  t.clock.fire();
  assert.equal(t.storage.data.get(SAVE_KEY), theirs);
  assert.equal(t.saver.isLocked(), true);
  assert.deepEqual(t.codes(), ['other-tab']);
  t.saver.schedule();
  t.saver.flush();
  assert.equal(t.storage.writes, 0);
});

test('other tab reset the save, or created the first one: this tab does not overwrite', () => {
  const reset = setup({ [SAVE_KEY]: saved(5) });
  reset.saver.load();
  reset.storage.data.delete(SAVE_KEY);
  reset.saver.schedule();
  reset.clock.fire();
  assert.equal(reset.saver.isLocked(), true);
  assert.equal(reset.storage.data.has(SAVE_KEY), false);

  const fresh = setup();
  fresh.saver.load(); // empty: revision 0
  fresh.storage.data.set(SAVE_KEY, saved(1));
  fresh.saver.schedule();
  fresh.clock.fire();
  assert.equal(fresh.saver.isLocked(), true);
  assert.deepEqual(fresh.codes(), ['other-tab']);
});

test('other tab runs a newer game version: this tab does not overwrite it', () => {
  const t = setup({ [SAVE_KEY]: saved(5) });
  t.saver.load();
  const theirs = saved(5, (doc) => { doc.version = SAVE_VERSION + 1; });
  t.storage.data.set(SAVE_KEY, theirs);
  t.saver.schedule();
  t.clock.fire();
  assert.equal(t.storage.data.get(SAVE_KEY), theirs);
  assert.deepEqual(t.codes(), ['other-tab']);
});

test('own writes never look like another tab: revisions stay in step', () => {
  const t = setup({ [SAVE_KEY]: saved(5) });
  t.saver.load();
  for (let i = 0; i < 3; i++) { t.saver.schedule(); t.clock.fire(); }
  assert.equal(t.stored().revision, 8);
  assert.equal(t.saver.isLocked(), false);
  assert.deepEqual(t.events, []);
});

test('stored text that became unreadable is overwritten (nothing to protect)', () => {
  const t = setup({ [SAVE_KEY]: saved(5) });
  t.saver.load();
  t.storage.data.set(SAVE_KEY, 'hand edited {{{');
  t.saver.schedule();
  t.clock.fire();
  assert.equal(t.stored().revision, 6);
});

// ---------- reset ----------

test('reset: removes the save, keeps backups, clears the timer and blocks later writes', () => {
  const t = setup({ [SAVE_KEY]: saved(5), [BACKUP_KEY]: 'old' });
  t.saver.load();
  t.saver.schedule();
  assert.equal(t.clock.pending, 1);
  assert.equal(t.saver.reset(), true);
  assert.equal(t.clock.pending, 0);
  assert.equal(t.storage.data.has(SAVE_KEY), false);
  assert.equal(t.storage.data.get(BACKUP_KEY), 'old');
  t.saver.schedule();
  t.saver.flush(); // e.g. the page-exit flush while reloading
  assert.equal(t.storage.data.has(SAVE_KEY), false);
  assert.equal(t.storage.writes, 0);
});

test('reset: if removal fails it says so and saving keeps working', () => {
  const t = setup({ [SAVE_KEY]: saved(5) });
  t.saver.load();
  t.storage.failRemove = true;
  assert.equal(t.saver.reset(), false);
  assert.equal(t.saver.isLocked(), false);
  t.saver.schedule();
  t.clock.fire();
  assert.equal(t.stored().revision, 6);
});