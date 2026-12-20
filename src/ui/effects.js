// Visual effects only. No game logic, the only saved state is the Effects toggle (main.js reads it with getEffectsEnabled).
// Entry points: initEffects() once at startup, playReveal(aura, mode) after a roll,
// setWeather(biomeId) whenever the biome is drawn.
// playReveal also triggers the Milestone 7c sound (ui/audio.js), so main.js has no sound code.
import { REVEALS, SHORT_REVEAL, NO_REVEAL, WEATHER } from '../data/effects.js';
import { initParticles, startBurst, setWeatherConfig, clearParticles } from './particles.js';
import { initAudio, playSoundFor } from './audio.js';

// Pure and DOM-free, so it is unit tested.
// mode: 'manual' (player rolled), 'stopped' (Auto-Roll stopped on this Aura),
//       'auto' (Auto-Roll still running). Only manual and stopped may be cinematic.
// activePriority: priority of the cinematic on screen now, 0 if none.
export function chooseReveal(tierId, mode, activePriority = 0, reveals = REVEALS) {
  const reveal = reveals[tierId] ?? NO_REVEAL;
  if (mode === 'auto' && reveal.auto) return reveal.auto; // lighter look while Auto-Roll runs
  if (reveal.style !== 'cinematic') return reveal;
  if (mode !== 'manual' && mode !== 'stopped') return SHORT_REVEAL;
  if (reveal.priority < activePriority) return SHORT_REVEAL; // equal or higher may replace
  return reveal;
}

let enabled = true;        // the Settings toggle (saved by Milestone 8)
let activePriority = 0;    // 0 = no cinematic playing
let cinematicTimer = null;
let cardTimer = null;      // at most ONE card effect is live; a new one cancels the old
let cardNode = null;
let cardClass = '';
let weatherId = null;      // the biome id last given to setWeather

const prefersReducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// Checked on every reveal, so a system setting change takes effect on the next roll.
const effectsActive = () => enabled && !prefersReducedMotion();

const overlay = () => document.getElementById('reveal-fx');

function clearCinematic() {
  clearTimeout(cinematicTimer);
  cinematicTimer = null;
  activePriority = 0;
  overlay()?.classList.remove('fx-on');
}

function clearCard() {
  clearTimeout(cardTimer);
  cardTimer = null;
  cardNode?.classList.remove(cardClass);
  cardNode = null;
}

// Weather follows the Effects toggle: off = canvas cleared and loop stopped.
function applyWeather() {
  if (effectsActive()) setWeatherConfig(WEATHER[weatherId] ?? null);
  else clearParticles();
}

// Safe to call on every render: the same biome again does nothing.
export function setWeather(biomeId) {
  if (biomeId === weatherId) return;
  weatherId = biomeId;
  applyWeather();
}

export function setEffectsEnabled(on) {
  enabled = Boolean(on);
  if (!enabled) { clearCinematic(); clearCard(); }
  applyWeather(); // off clears the particles, on brings the current weather back
}

// Saving support (Milestone 8). This is the player's own choice, not the reduced-motion override.
export const getEffectsEnabled = () => enabled;

// Puts the saved choice back at startup. Weather starts later, from the first setWeather call.
export function restoreEffectsEnabled(on) {
  enabled = Boolean(on);
  const box = document.getElementById('set-effects');
  if (box) box.checked = enabled && !prefersReducedMotion();
  if (weatherId !== null) applyWeather();
}

// Wires the Settings checkbox and cancels a cinematic when the tab is hidden.
export function initEffects() {
  const reduced = prefersReducedMotion();
  const box = document.getElementById('set-effects');
  if (box) {
    box.checked = enabled && !reduced;
    box.disabled = reduced;
    box.addEventListener('change', () => setEffectsEnabled(box.checked));
  }
  const note = document.getElementById('effects-note');
  if (note) note.hidden = !reduced;
  document.addEventListener('visibilitychange', () => { if (document.hidden) clearCinematic(); });
  initParticles();
  initAudio();
}

// The class is removed by a timer, because animationend never fires when animations are
// disabled. Auto-Roll can draw a new card every 250 ms: the old card is already gone from
// the page, so cancelling its timer here leaves no stale timers and no overlapping effects.
function playCard(card, reveal) {
  clearCard();
  cardClass = `fx-${reveal.style}`;
  card.style.setProperty('--fx-ms', `${reveal.ms}ms`);
  if (reveal.from) card.style.setProperty('--fx-from', reveal.from);
  card.classList.add(cardClass);
  cardNode = card;
  cardTimer = setTimeout(clearCard, reveal.ms + 50);
}

// One shared overlay: starting a new cinematic cancels the old one. Never queued.
function playCinematic(aura, reveal) {
  const fx = overlay();
  if (!fx) return;
  clearCinematic();
  fx.style.setProperty('--aura', aura.visual.color);
  fx.style.setProperty('--fx-ms', `${reveal.ms}ms`);
  void fx.offsetWidth; // forces a reflow so the animations restart from the beginning
  fx.classList.add('fx-on');
  activePriority = reveal.priority;
  cinematicTimer = setTimeout(clearCinematic, reveal.ms + 100);
}

// Burst starts at the middle of the revealed card (screen middle if there is no card).
function originOf(card) {
  const r = card?.getBoundingClientRect();
  return r
    ? { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
}

// Call AFTER the card is drawn. A visual bug must never stop the game or Auto-Roll.
export function playReveal(aura, mode, session, soundMode = mode) {
  // Sound first, and before the effects check: it must work with Visual effects off or
  // reduced motion on. It has its own try/catch, so an audio problem never reaches the game.
  playSoundFor(aura?.tier, soundMode, session); // session: only used by mode 'auto' (see ui/audio.js)
  try {
    if (!effectsActive()) return;
    const card = document.querySelector('#result .result');
    const reveal = chooseReveal(aura.tier, mode, activePriority);
    if (reveal.style !== 'none') {
      if (card) playCard(card, reveal);
      if (reveal.style === 'cinematic') playCinematic(aura, reveal);
    }
    // Same rule as the cinematic: no burst while Auto-Roll is still running.
    const burst = REVEALS[aura.tier]?.burst;
    if (burst && (mode === 'manual' || mode === 'stopped')) {
      startBurst(burst, originOf(card), aura.visual.color);
    }
  } catch (err) {
    console.error('Reveal effect error:', err);
  }
}