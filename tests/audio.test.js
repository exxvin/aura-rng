import test from 'node:test';
import assert from 'node:assert/strict';
import {
  soundPlan, buildNotes, soundDuration, canPlay, clampVolume,
  newAutoState, beginAutoSession, endAutoSession, countAutoRoll,
  startAutoSound, stopAutoSound, autoRollSuccessCount, recordAutoRollSuccess,
  setSoundEnabled, playSoundFor,
} from '../src/ui/audio.js';
import { SOUNDS, TICK, AUTO_TICK, AUTO_TICK_EVERY, REVEAL_DELAY_MS, MAX_NOTES, MAX_NOTE_GAIN, DEFAULT_VOLUME } from '../src/data/sounds.js';
import { TIERS } from '../src/data/tiers.js';

const ordered = [...TIERS].sort((a, b) => a.order - b.order).map((t) => t.id);
const totalGain = (sound) => buildNotes(sound).reduce((sum, n) => sum + n.gain, 0);

test('a manual roll plays the tick, then the tier sound after a short delay', () => {
  const plan = soundPlan('rare', 'manual');
  assert.equal(plan.length, 2);
  assert.equal(plan[0].sound, TICK);
  assert.equal(plan[0].delay, 0);
  assert.equal(plan[1].sound, SOUNDS.rare);
  assert.equal(plan[1].delay, REVEAL_DELAY_MS);
});

test('Auto-Roll that is still running plays nothing, for every tier', () => {
  for (const id of ordered) assert.deepEqual(soundPlan(id, 'auto'), []);
});

test('Auto-Roll stopping plays the reveal sound once, with no tick', () => {
  for (const id of ordered) {
    const plan = soundPlan(id, 'stopped');
    assert.equal(plan.length, 1);
    assert.equal(plan[0].sound, SOUNDS[id]);
    assert.equal(plan[0].delay, 0);
  }
});

test('an unknown tier gets only the tick on a manual roll and nothing when stopped', () => {
  assert.deepEqual(soundPlan('nope', 'manual').map((p) => p.sound), [TICK]);
  assert.deepEqual(soundPlan('nope', 'stopped'), []);
  assert.deepEqual(soundPlan('rare', 'unknown-mode'), []);
});

test('the tick ends before the reveal sound starts', () => {
  assert.ok(soundDuration(buildNotes(TICK)) * 1000 < REVEAL_DELAY_MS);
});

test('a lower-priority sound is dropped while a higher one is playing', () => {
  const playing = { end: 2.5, priority: SOUNDS.mythic.priority };
  assert.equal(canPlay(playing, 1.0, SOUNDS.rare.priority), false);
  assert.equal(canPlay(playing, 1.0, TICK.priority), false);
});

test('equal or higher priority may replace, and anything may play once it has ended', () => {
  const playing = { end: 2.5, priority: SOUNDS.epic.priority };
  assert.equal(canPlay(playing, 1.0, SOUNDS.epic.priority), true);
  assert.equal(canPlay(playing, 1.0, SOUNDS.mythic.priority), true);
  assert.equal(canPlay(playing, 2.5, SOUNDS.common.priority), true);
  assert.equal(canPlay({ end: 0, priority: 0 }, 0, TICK.priority), true);
});

test('buildNotes caps the note count and the loudness, whatever the data says', () => {
  const wild = { priority: 1, wave: 'sine', len: 100, gain: 5, notes: Array.from({ length: 20 }, (_, i) => [440, i * 10]), boom: { freq: 40, len: 500, gain: 9 } };
  const notes = buildNotes(wild);
  assert.equal(notes.length, MAX_NOTES);
  assert.ok(notes.every((n) => n.gain <= MAX_NOTE_GAIN));
});

test('a mythic sound is longer and fuller than a rare one', () => {
  const rare = buildNotes(SOUNDS.rare);
  const mythic = buildNotes(SOUNDS.mythic);
  assert.ok(soundDuration(mythic) > soundDuration(rare) * 2);
  assert.ok(mythic.length > rare.length);
  assert.ok(Math.min(...mythic.map((n) => n.freq)) < Math.min(...rare.map((n) => n.freq))); // lower, deeper
});

test('every tier has a sound, and priority and length only go up with tier order', () => {
  let prev = null;
  for (const id of ordered) {
    const s = SOUNDS[id];
    assert.ok(s, `no sound for ${id}`);
    const dur = soundDuration(buildNotes(s));
    if (prev) {
      assert.ok(s.priority > prev.priority, `${id} priority`);
      assert.ok(dur >= prev.dur, `${id} length`);
    }
    prev = { priority: s.priority, dur };
  }
  assert.ok(TICK.priority < SOUNDS[ordered[0]].priority);
});

test('every sound is within the note, loudness and pitch limits', () => {
  for (const sound of [TICK, ...Object.values(SOUNDS)]) {
    const notes = buildNotes(sound);
    assert.ok(notes.length >= 1 && notes.length <= MAX_NOTES);
    assert.ok(totalGain(sound) <= 1, `total gain ${totalGain(sound)}`);
    assert.ok(notes.every((n) => n.freq >= 20 && n.freq <= 20000 && n.dur > 0 && n.at >= 0));
  }
});

test('clampVolume keeps the volume in 0..1 and falls back to the default', () => {
  assert.equal(clampVolume(0.5), 0.5);
  assert.equal(clampVolume(-3), 0);
  assert.equal(clampVolume(7), 1);
  assert.equal(clampVolume('abc'), DEFAULT_VOLUME);
  assert.equal(clampVolume(undefined), DEFAULT_VOLUME);
});

// ---------- Auto-Roll counter and session guard ----------

// Runs n successful Auto-Roll rolls in one session. Returns the state and the roll numbers that ticked.
function runAuto(state, session, n) {
  const ticks = [];
  for (let i = 1; i <= n; i++) {
    const r = countAutoRoll(state, session);
    state = r.state;
    if (r.play) ticks.push(i);
  }
  return { state, ticks };
}

test('the auto tick is quiet, low priority and lower than the manual tick', () => {
  assert.equal(AUTO_TICK_EVERY, 1);
  assert.ok(AUTO_TICK.gain < TICK.gain);
  assert.ok(AUTO_TICK.gain <= 0.08);
  assert.ok(AUTO_TICK.priority <= TICK.priority);
  assert.ok(AUTO_TICK.priority < SOUNDS[ordered[0]].priority); // below every reveal
  assert.ok(soundDuration(buildNotes(AUTO_TICK)) <= 0.1);
});

test('Auto-Roll ticks after every successful roll', () => {
  const s = beginAutoSession(newAutoState());
  const { state, ticks } = runAuto(s, s.session, 9);
  assert.deepEqual(ticks, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.equal(state.autoRollSuccessCount, 9);
});

test('a new Auto-Roll session resets the counter', () => {
  let s = beginAutoSession(newAutoState());
  s = runAuto(s, s.session, 4).state;
  assert.equal(s.autoRollSuccessCount, 4);
  s = endAutoSession(s);
  assert.equal(s.autoRollSuccessCount, 0);
  s = beginAutoSession(s);
  assert.equal(s.autoRollSuccessCount, 0);
  assert.deepEqual(runAuto(s, s.session, 3).ticks, [1, 2, 3]);
});

test('after Auto-Roll stops, a stale session changes nothing and never ticks', () => {
  let s = beginAutoSession(newAutoState());
  const old = s.session;
  s = endAutoSession(s);
  const r = runAuto(s, old, 9);
  assert.deepEqual(r.ticks, []);
  assert.equal(r.state.autoRollSuccessCount, 0);
});

test('a stale session cannot count in the next session either', () => {
  let s = beginAutoSession(newAutoState());
  const old = s.session;
  s = beginAutoSession(endAutoSession(s));
  assert.notEqual(s.session, old);
  assert.deepEqual(runAuto(s, old, 6).ticks, []);
  assert.equal(s.autoRollSuccessCount, 0);
});

test('a received stopping Aura counts, but suppresses its due Auto-Roll tick', () => {
  const session = startAutoSound();
  recordAutoRollSuccess(session, false);
  assert.equal(autoRollSuccessCount(), 1);
  stopAutoSound();
});

test('a stopping Aura plays only its tier reveal after the session ends', () => {
  const originalWindow = globalThis.window;
  const originalDocument = globalThis.document;
  const startedFrequencies = [];
  const param = {
    value: 0,
    setValueAtTime() {},
    setTargetAtTime() {},
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
  };
  const node = () => ({ gain: { ...param }, connect() {}, disconnect() {} });
  class FakeAudioContext {
    currentTime = 0;
    state = 'running';
    destination = {};
    createGain() { return node(); }
    createDynamicsCompressor() { return node(); }
    createOscillator() {
      const oscillator = {
        type: '',
        frequency: { value: 0 },
        connect() {},
        start() { startedFrequencies.push(this.frequency.value); },
        stop() {},
        disconnect() {},
      };
      return oscillator;
    }
    resume() { return Promise.resolve(); }
  }

  globalThis.window = { AudioContext: FakeAudioContext };
  globalThis.document = { hidden: false };
  try {
    setSoundEnabled(true); // initializes the context and plays its confirmation tick
    startedFrequencies.length = 0;
    const session = startAutoSound();
    recordAutoRollSuccess(session, false);
    assert.deepEqual(startedFrequencies, []); // no periodic tick on the stopping Aura

    stopAutoSound();
    playSoundFor('rare', 'stopped');
    assert.deepEqual(startedFrequencies, [523, 659, 784]); // one tier reveal, no tick
  } finally {
    setSoundEnabled(false);
    stopAutoSound();
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
  }
});

test('nothing counts before any Auto-Roll session has started', () => {
  const s = newAutoState();
  assert.deepEqual(runAuto(s, s.session, 6).ticks, []);
  assert.deepEqual(runAuto(s, 0, 6).ticks, []);
});

test('an auto tick can never cut off a reveal, but a reveal replaces a tick', () => {
  for (const id of ordered) {
    assert.equal(canPlay({ end: 2, priority: SOUNDS[id].priority }, 1, AUTO_TICK.priority), false);
    assert.equal(canPlay({ end: 2, priority: AUTO_TICK.priority }, 1, SOUNDS[id].priority), true);
  }
});

test('Auto-Roll stopping plays one reveal and never a tick, so the final reveal is exactly once', () => {
  for (const id of ordered) {
    const plan = soundPlan(id, 'stopped');
    assert.equal(plan.length, 1);
    assert.ok(plan.every((p) => p.sound !== AUTO_TICK && p.sound !== TICK));
  }
});