// Synthesized sounds (Milestone 7c). Data only: a new tier needs one new row here, no code change.
// A sound is a few short notes played by Web Audio oscillators. No audio files.
//   priority: higher beats lower. A lower-priority sound never cuts off a higher one.
//   wave:     'sine' | 'triangle' | 'square' | 'sawtooth'
//   notes:    [[frequency in Hz, start in ms], ...]  same start = a chord
//   len:      how long each note rings, in ms
//   gain:     loudness of each note, 0 to 1 (all notes of one sound should add up to 1 or less)
//   boom:     optional low sine under the sound: { freq, len, gain }
// Higher tiers are longer, fuller and lower, so a Mythic feels bigger than a Rare.
export const SOUNDS = {
  common:    { priority: 1, wave: 'sine',     notes: [[520, 0]], len: 140, gain: 0.2 },
  uncommon:  { priority: 2, wave: 'sine',     notes: [[587, 0], [880, 90]], len: 220, gain: 0.22 },
  rare:      { priority: 3, wave: 'triangle', notes: [[523, 0], [659, 90], [784, 180]], len: 320, gain: 0.25 },
  epic:      { priority: 4, wave: 'triangle', notes: [[392, 0], [494, 0], [587, 0], [1175, 160], [1568, 260]], len: 700, gain: 0.16 },
  legendary: { priority: 5, wave: 'triangle', notes: [[330, 0], [415, 0], [494, 0], [659, 0], [1319, 200], [1760, 320]], len: 1100, gain: 0.12,
               boom: { freq: 80, len: 900, gain: 0.25 } },
  mythic:    { priority: 6, wave: 'triangle', notes: [[220, 0], [277, 0], [330, 0], [440, 0], [880, 250], [1320, 450], [1760, 650]], len: 1600, gain: 0.09,
               boom: { freq: 50, len: 1800, gain: 0.3 } },
};

// The small tick on every manual Roll. Priority 0: it never cuts anything off.
export const TICK = { priority: 0, wave: 'triangle', notes: [[1000, 0]], len: 50, gain: 0.12 };

// The quiet tick after each successfully processed Auto-Roll roll.
// Quieter and lower than the manual tick, and priority 0, so it never cuts off a reveal.
export const AUTO_TICK = { priority: 0, wave: 'triangle', notes: [[700, 0]], len: 40, gain: 0.08 };
export const AUTO_TICK_EVERY = 1;

// The reveal sound starts this long after the tick, so the two never overlap.
export const REVEAL_DELAY_MS = 90;

// Safety limits, enforced in code even if a data row breaks them.
export const MAX_NOTES = 8;        // oscillators per sound
export const MAX_NOTE_GAIN = 0.35; // loudest single note

export const DEFAULT_VOLUME = 1; // 0 to 1. Sound itself starts OFF.