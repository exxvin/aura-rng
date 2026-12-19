// Reveal looks per tier. Data only: a new tier needs one new row here, no code change.
//   style:    'none' | 'pop' | 'pop-glow' | 'short' | 'cinematic'
//   ms:       how long the effect lasts (a timer cleans it up, not animationend)
//   from:     pop and pop-glow only: starting scale of the pop (lower = deeper pop)
//   auto:     optional look used instead while Auto-Roll is running
//   priority: cinematic only. A lower number never interrupts a higher one.
export const REVEALS = {
  common:    { style: 'pop',      ms: 220, from: 0.95, auto: { style: 'pop', ms: 90,  from: 0.98 } },
  uncommon:  { style: 'pop-glow', ms: 300, from: 0.94, auto: { style: 'pop', ms: 150, from: 0.96 } },
  rare:      { style: 'short',     ms: 500 },
  epic:      { style: 'cinematic', ms: 1400, priority: 1 },
  legendary: { style: 'cinematic', ms: 2000, priority: 2 },
  mythic:    { style: 'cinematic', ms: 2800, priority: 3 },
};

// What a cinematic tier plays when it may not use the overlay
// (Auto-Roll still running, or a higher-priority cinematic is already on screen).
export const SHORT_REVEAL = { style: 'short', ms: 500 };

export const NO_REVEAL = { style: 'none', ms: 0 };