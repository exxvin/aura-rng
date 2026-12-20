// Sound only (Milestones 7c). No game logic, the only saved state is Sound on and volume (main.js reads them with getSoundEnabled and getVolume).
// The top half is pure and DOM-free, so it is unit tested. The bottom half owns the
// AudioContext. Entry points: initAudio() once at startup, playSoundFor(tierId, mode, session)
// after a roll, startAutoSound() / stopAutoSound() when Auto-Roll starts and stops.
import {
  SOUNDS, TICK, AUTO_TICK, AUTO_TICK_EVERY, REVEAL_DELAY_MS, MAX_NOTES, MAX_NOTE_GAIN, DEFAULT_VOLUME,
} from '../data/sounds.js';

// ---------- Pure part ----------

// What plays for a roll. A list of { sound, delay (ms) }, in order.
//   manual:  a small tick, then the tier's reveal sound just after it
//   stopped: Auto-Roll stopped on this Aura: the reveal sound only
//   auto:    Auto-Roll still running: no reveal here. Its quiet success tick is handled below.
export function soundPlan(tierId, mode, sounds = SOUNDS) {
  const reveal = sounds[tierId];
  if (mode === 'manual') {
    return [{ sound: TICK, delay: 0 }, ...(reveal ? [{ sound: reveal, delay: REVEAL_DELAY_MS }] : [])];
  }
  if (mode === 'stopped' && reveal) return [{ sound: reveal, delay: 0 }];
  return [];
}

// Turns a data row into the exact notes to play: { freq, at, dur, gain, wave } (seconds).
// Enforces the note cap and the loudness ceiling, whatever the data says.
export function buildNotes(sound) {
  const notes = [];
  if (sound.boom) {
    notes.push({ freq: sound.boom.freq, at: 0, dur: sound.boom.len / 1000, gain: sound.boom.gain, wave: 'sine' });
  }
  for (const [freq, atMs] of sound.notes) {
    notes.push({ freq, at: atMs / 1000, dur: sound.len / 1000, gain: sound.gain, wave: sound.wave });
  }
  return notes.slice(0, MAX_NOTES).map((n) => ({ ...n, gain: Math.min(n.gain, MAX_NOTE_GAIN) }));
}

// Seconds until the last note has finished.
export const soundDuration = (notes) => Math.max(0, ...notes.map((n) => n.at + n.dur));

// The priority rule. `playing` = { end, priority } of the sound still playing (end in seconds).
// A lower-priority sound that would start while a higher one is still playing is dropped,
// never queued. Equal or higher may replace it.
export function canPlay(playing, start, priority) {
  return !(start < playing.end && priority < playing.priority);
}

export function clampVolume(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : DEFAULT_VOLUME;
}

// --- Auto-Roll session and counter (pure) ---
// autoRollSuccessCount counts successful Auto-Roll rolls in the current session only. It is not
// the player's roll count and not the manual roll count, and it is never saved.
// `session` is an id: calls carrying an old id (after Auto-Roll stopped or restarted) change nothing.
export const newAutoState = () => ({ session: 0, active: false, autoRollSuccessCount: 0 });

export const beginAutoSession = (s) => ({ session: s.session + 1, active: true, autoRollSuccessCount: 0 });

// Ending also bumps the id, so a stale callback can never match the next session either.
export const endAutoSession = (s) => ({ session: s.session + 1, active: false, autoRollSuccessCount: 0 });

// One successful Auto-Roll roll was processed. Returns the new state and whether to tick now.
export function countAutoRoll(s, session, every = AUTO_TICK_EVERY) {
  if (!s.active || session !== s.session) return { state: s, play: false };
  const count = s.autoRollSuccessCount + 1;
  return { state: { ...s, autoRollSuccessCount: count }, play: count % every === 0 };
}

// ---------- Web Audio part (needs a browser) ----------
const SILENT = { end: 0, priority: 0, bus: null, kind: '' };

let enabled = false;           // Sound starts OFF; the player turns it on in Settings (saved by Milestone 8)
let volume = DEFAULT_VOLUME;
let ctx = null;                // created lazily: browsers only allow audio after a click or key press
let master = null;             // one master volume for everything
let active = SILENT;           // the one sound that may still be playing. kind: 'auto-tick' or 'sound'
let autoState = newAutoState();

function ensureContext() {
  if (!enabled) return null;
  if (!ctx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null; // no Web Audio here: silent, game unaffected
    ctx = new AudioCtx();
    master = ctx.createGain();
    master.gain.value = volume;
    const limiter = ctx.createDynamicsCompressor(); // stops clipping when many notes stack
    master.connect(limiter);
    limiter.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

// Fades the sound that is playing out, from time `at`. Used when a higher or equal sound replaces it.
function fadeActive(at) {
  if (active.bus) active.bus.gain.setTargetAtTime(0, at, 0.015);
}

// Cancels a playing Auto-Roll tick and nothing else. A reveal is never touched.
function cancelAutoTick() {
  if (ctx && active.kind === 'auto-tick') {
    fadeActive(ctx.currentTime);
    active = SILENT;
  }
}

function playOne(sound, delayMs, kind = 'sound') {
  if (document.hidden) return; // a hidden tab stays silent, and must not wake a suspended context
  const c = ensureContext();
  if (!c) return;
  const start = c.currentTime + delayMs / 1000;
  if (!canPlay(active, start, sound.priority)) return;
  fadeActive(start);

  const notes = buildNotes(sound);
  const bus = c.createGain(); // this sound's own volume knob, so it can be faded alone
  bus.connect(master);
  let left = notes.length;
  for (const n of notes) {
    const osc = c.createOscillator();
    const env = c.createGain();
    const t0 = start + n.at;
    osc.type = n.wave;
    osc.frequency.value = n.freq;
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(n.gain, t0 + 0.01);            // fast attack, no click
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + n.dur);       // smooth decay
    osc.connect(env);
    env.connect(bus);
    osc.start(t0);
    osc.stop(t0 + n.dur + 0.02);
    osc.onended = () => { // everything cleans itself up, so nothing leaks over a long session
      osc.disconnect();
      env.disconnect();
      if (--left === 0) bus.disconnect();
    };
  }
  active = { end: start + soundDuration(notes), priority: sound.priority, bus, kind };
}

// Record one successfully received Auto-Roll Aura. No timer: this runs from the existing cycle.
export function recordAutoRollSuccess(session, allowTick = true) {
  try {
    const { state, play } = countAutoRoll(autoState, session);
    autoState = state;
    if (play && allowTick) playOne(AUTO_TICK, 0, 'auto-tick');
  } catch (err) {
    console.error('Sound error:', err);
  }
}

// Call from the roll hooks. A sound bug must never stop the game or Auto-Roll.
// `session` is only used by mode 'auto'.
export function playSoundFor(tierId, mode, session) {
  try {
    if (mode === 'auto') return recordAutoRollSuccess(session);
    for (const { sound, delay } of soundPlan(tierId, mode)) playOne(sound, delay);
  } catch (err) {
    console.error('Sound error:', err);
  }
}

// Auto-Roll turned ON: a new session with the counter at 0. Returns the id for playReveal calls.
export function startAutoSound() {
  autoState = beginAutoSession(autoState);
  return autoState.session;
}

// Auto-Roll stopped for any reason: invalidate the session, reset the counter, cancel a pending tick.
export function stopAutoSound() {
  autoState = endAutoSession(autoState);
  try { cancelAutoTick(); } catch (err) { console.error('Sound error:', err); }
}

export const autoRollSuccessCount = () => autoState.autoRollSuccessCount;

export function setSoundEnabled(on) {
  enabled = Boolean(on);
  autoState = { ...autoState, autoRollSuccessCount: 0 }; // counting restarts from 0 either way; the session stays valid
  if (!enabled) {
    if (ctx) fadeActive(ctx.currentTime);
    active = SILENT;
  } else {
    playSoundFor('none', 'manual'); // a small tick so the player hears that it works (also unlocks audio)
  }
}

// Takes effect immediately, including on a sound that is already playing.
export function setVolume(v) {
  volume = clampVolume(v);
  if (master) master.gain.setTargetAtTime(volume, ctx.currentTime, 0.015);
}

// Saving support (Milestone 8): main.js reads the two settings and puts them back at startup.
export const getSoundEnabled = () => enabled;
export const getVolume = () => volume;

// Restores saved settings quietly: no tick, and no AudioContext yet (that waits for a click).
export function restoreSound({ enabled: on, volume: v }) {
  enabled = Boolean(on);
  volume = clampVolume(v);
  const box = document.getElementById('set-sound');
  if (box) box.checked = enabled;
  const slider = document.getElementById('set-volume');
  if (slider) slider.value = String(Math.round(volume * 100));
}

// Wires the Settings controls. Sound starts OFF.
export function initAudio() {
  const box = document.getElementById('set-sound');
  if (box) {
    box.checked = enabled;
    box.addEventListener('change', () => setSoundEnabled(box.checked));
  }
  const slider = document.getElementById('set-volume');
  if (slider) {
    // The data file is the one source of truth for the starting volume. The slider is set FROM it,
    // never read from the HTML value="..." attribute (that is why changing DEFAULT_VOLUME did nothing).
    volume = clampVolume(DEFAULT_VOLUME);
    slider.value = String(Math.round(volume * 100));
    slider.addEventListener('input', () => setVolume(Number(slider.value) / 100)); // live while dragging
    slider.addEventListener('change', () => playSoundFor('none', 'manual'));       // tick on release to hear the level
  }
  // A hidden tab goes silent and drops what was playing; it resumes when visible again.
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) {
      fadeActive(ctx.currentTime);
      active = SILENT;
      ctx.suspend().catch(() => {});
    } else if (enabled) {
      ctx.resume().catch(() => {});
    }
  });
}