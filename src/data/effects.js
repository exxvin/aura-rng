// Reveal looks per tier. Data only: a new tier needs one new row here, no code change.
//   style:    'none' | 'pop' | 'pop-glow' | 'short' | 'cinematic'
//   ms:       how long the effect lasts (a timer cleans it up, not animationend)
//   from:     pop and pop-glow only: starting scale of the pop (lower = deeper pop)
//   auto:     optional look used instead while Auto-Roll is running
//   priority: cinematic only. A lower number never interrupts a higher one.
//   burst:    optional particle burst (Milestone 7b). No burst row = no particles.
//     count: particles   speed: outward start speed in px/s (higher = wider spread)
//     life:  lifetime in ms   size: dot radius in px
//     Higher tiers should have higher speed and life, so they look bigger.
export const REVEALS = {
  common:    { style: 'pop',      ms: 220, from: 0.95, auto: { style: 'pop', ms: 90,  from: 0.98 } },
  uncommon:  { style: 'pop-glow', ms: 300, from: 0.94, auto: { style: 'pop', ms: 150, from: 0.96 } },
  rare:      { style: 'short',     ms: 500,               burst: { count: 24,  speed: 180, life: 700,  size: 3 } },
  epic:      { style: 'cinematic', ms: 1400, priority: 1, burst: { count: 48,  speed: 260, life: 1000, size: 3.5 } },
  legendary: { style: 'cinematic', ms: 2000, priority: 2, burst: { count: 72,  speed: 340, life: 1400, size: 4 } },
  mythic:    { style: 'cinematic', ms: 2800, priority: 3, burst: { count: 100, speed: 440, life: 1900, size: 4.5 } },
};

// What a cinematic tier plays when it may not use the overlay
// (Auto-Roll still running, or a higher-priority cinematic is already on screen).
export const SHORT_REVEAL = { style: 'short', ms: 500 };

export const NO_REVEAL = { style: 'none', ms: 0 };

// ---------- Milestone 7b: particles ----------
// Hard limit on live particles (weather + bursts together).
export const PARTICLE_CAP = 200;

// Burst particles slow down by this much per second. Lower = they travel farther.
export const BURST_DRAG = 1.5;

// Weather is drawn at full strength over the central roll panel and at this fraction
// everywhere else, so the main play area is the most noticeable.
export const WEATHER_OUTSIDE = 0.6;

// Ambient weather, keyed by biome id. A biome with no row (Normal) has no weather.
// A row is one layer, or a list of layers (their counts add up; keep the total at about 40).
// Layer fields:
//   shape:   'line' (streak along its motion) | 'dot' | 'glow' (dot with a soft halo)
//            | 'blob' (big soft round haze, size = radius)
//   color:   6-digit hex only, like '#9fb4d8' (blobs add '00' to it for the soft edge)
//   count:   particles in this layer
//   vx, vy:  [min, max] speed in px/s. Negative vy = upward.
//   size:    [min, max] px (line length, dot or glow core radius, blob radius)
//   alpha:   [min, max] 0 to 1. Keep it at 0.5 or less so text stays readable.
//   twinkle: optional, how fast alpha pulses (radians/s)
//   width:   optional, line thickness in px
// Each biome differs in shape, direction, speed and color, so they are easy to tell apart.
export const WEATHER = {
  rainy: { shape: 'line', color: '#b4c8f0', count: 40, vx: [-110, -75], vy: [700, 900], size: [12, 22], alpha: [0.3, 0.5], width: 1.4 },
  starfall: [
    { shape: 'glow', color: '#ffeeb0', count: 24, vx: [30, 70],   vy: [50, 110],  size: [1.5, 3],  alpha: [0.45, 0.8], twinkle: 3 },
    { shape: 'line', color: '#fff4c8', count: 4,  vx: [420, 560], vy: [300, 400], size: [40, 70],  alpha: [0.5, 0.75], width: 1.6 }, // the occasional bright streaks
  ],
  corruption: [
    { shape: 'blob', color: '#7a3dbb', count: 12, vx: [-8, 8],    vy: [-22, -10], size: [90, 160], alpha: [0.16, 0.26] },
    { shape: 'glow', color: '#c07bff', count: 14, vx: [-12, 12],  vy: [-45, -20], size: [1.5, 3],  alpha: [0.45, 0.8], twinkle: 2 },
  ],
  windy: { shape: 'line', color: '#dfe8ff', count: 34, vx: [1000, 1500], vy: [-20, 20], size: [90, 200], alpha: [0.2, 0.36], width: 1.2 },
};