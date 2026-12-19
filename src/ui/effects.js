// Visual effects only. No game logic, no state that belongs in a save file.
// Entry points: initEffects() once at startup, playReveal(aura, mode) after a roll.
import { REVEALS, SHORT_REVEAL, NO_REVEAL } from '../data/effects.js';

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

let enabled = true;        // the Settings toggle (not saved until M8)
let activePriority = 0;    // 0 = no cinematic playing
let cinematicTimer = null;
let cardTimer = null;      // at most ONE card effect is live; a new one cancels the old
let cardNode = null;
let cardClass = '';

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

export function setEffectsEnabled(on) {
  enabled = Boolean(on);
  if (!enabled) { clearCinematic(); clearCard(); }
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

// Call AFTER the card is drawn. A visual bug must never stop the game or Auto-Roll.
export function playReveal(aura, mode) {
  try {
    if (!effectsActive()) return;
    const reveal = chooseReveal(aura.tier, mode, activePriority);
    if (reveal.style === 'none') return;
    const card = document.querySelector('#result .result');
    if (card) playCard(card, reveal);
    if (reveal.style === 'cinematic') playCinematic(aura, reveal);
  } catch (err) {
    console.error('Reveal effect error:', err);
  }
}