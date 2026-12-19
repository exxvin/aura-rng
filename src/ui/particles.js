// Particles for bursts and weather (Milestone 7b). Visual only: no game logic, no saved state.
// The top half is pure and DOM-free, so it is unit tested. The bottom half owns the canvases
// and the requestAnimationFrame loop.
import { PARTICLE_CAP, BURST_DRAG, WEATHER_OUTSIDE } from '../data/effects.js';

const MARGIN = 150; // weather wraps this far outside the screen, so big blobs never pop in

// ---------- Pure part ----------
export const roomLeft = (list, cap = PARTICLE_CAP) => Math.max(0, cap - list.length);

// A WEATHER row is one layer or a list of layers. Always returns a list.
export const asLayers = (row) => (!row ? [] : Array.isArray(row) ? row : [row]);

// Wraps v into [-m, max + m), so a particle leaving one edge re-enters at the other.
export const wrap = (v, max, m = MARGIN) => {
  const span = max + 2 * m;
  return (((v + m) % span) + span) % span - m;
};

// 1 inside the focus rectangle (the central panel) or when there is none, else `outside`.
export function focusFactor(p, rect, outside = WEATHER_OUTSIDE) {
  if (!rect) return 1;
  const inside = p.x >= rect.left && p.x <= rect.right && p.y >= rect.top && p.y <= rect.bottom;
  return inside ? 1 : outside;
}

// Adds a burst to `list` (mutates it), trimmed to the room left under the cap.
// Returns how many particles were really added.
export function addBurst(list, cfg, origin, random, color, cap = PARTICLE_CAP) {
  const n = Math.min(cfg.count, roomLeft(list, cap));
  for (let i = 0; i < n; i++) {
    const angle = random() * Math.PI * 2;
    const speed = cfg.speed * (0.4 + 0.6 * random()); // a spread of speeds fills the circle
    const life = cfg.life * (0.6 + 0.4 * random());
    list.push({
      kind: 'burst', color,
      x: origin.x, y: origin.y,
      vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      drag: BURST_DRAG, life, maxLife: life,
      size: cfg.size * (0.6 + 0.8 * random()),
    });
  }
  return n;
}

// One layer. Weather particles start scattered over the whole screen. They never expire, they wrap.
export function spawnWeather(cfg, size, random, max = cfg.count) {
  const between = ([a, b]) => a + (b - a) * random();
  const out = [];
  for (let i = 0; i < Math.min(cfg.count, max); i++) {
    out.push({
      kind: 'weather', shape: cfg.shape, color: cfg.color, width: cfg.width ?? 1,
      x: random() * size.w, y: random() * size.h,
      vx: between(cfg.vx), vy: between(cfg.vy),
      size: between(cfg.size), alpha: between(cfg.alpha),
      twinkle: cfg.twinkle ?? 0, phase: random() * Math.PI * 2,
    });
  }
  return out;
}

// A whole WEATHER row (all its layers), never more than `max` particles in total.
export function spawnWeatherLayers(row, size, random, max = Infinity) {
  const out = [];
  for (const layer of asLayers(row)) out.push(...spawnWeather(layer, size, random, max - out.length));
  return out;
}

// Moves everything by dtMs. Returns the particles still alive (burst particles expire).
export function stepParticles(list, dtMs, size) {
  const s = dtMs / 1000; // dt is TIME, so speed is the same on 60 Hz and 144 Hz screens
  const alive = [];
  for (const p of list) {
    if (p.kind === 'burst') {
      p.life -= dtMs;
      if (p.life <= 0) continue;
      const k = Math.exp(-p.drag * s); // drag: speed fades smoothly at any frame rate
      p.vx *= k;
      p.vy *= k;
    } else {
      p.phase += p.twinkle * s;
    }
    p.x += p.vx * s;
    p.y += p.vy * s;
    if (p.kind === 'weather') {
      p.x = wrap(p.x, size.w);
      p.y = wrap(p.y, size.h);
    }
    alive.push(p);
  }
  return alive;
}

// ---------- Canvas part (needs a browser) ----------
let weatherCtx = null;
let burstCtx = null;
let focusEl = null;    // the central roll panel: weather is strongest over it
let focus = null;      // its rectangle, re-read every frame (it moves on resize and scroll)
let ready = false;
let size = { w: 0, h: 0 };
let list = [];
let weatherCfg = null; // remembered so weather can come back after the tab was hidden
let raf = 0;
let last = 0;

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2); // cap: high-DPI screens cost 4x pixels
  size = { w: window.innerWidth, h: window.innerHeight };
  for (const ctx of [weatherCtx, burstCtx]) {
    ctx.canvas.width = Math.round(size.w * dpr);
    ctx.canvas.height = Math.round(size.h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); // after setting width, which resets the transform
  }
}

function clearCanvases() {
  for (const ctx of [weatherCtx, burstCtx]) ctx.clearRect(0, 0, size.w, size.h);
}

function disc(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function drawWeather(p) {
  const twinkle = p.twinkle ? 0.55 + 0.45 * Math.sin(p.phase) : 1;
  const a = p.alpha * twinkle * focusFactor(p, focus);
  weatherCtx.globalAlpha = a;
  if (p.shape === 'line') {
    const len = Math.hypot(p.vx, p.vy) || 1; // the streak points along the motion
    weatherCtx.strokeStyle = p.color;
    weatherCtx.lineWidth = p.width;
    weatherCtx.beginPath();
    weatherCtx.moveTo(p.x, p.y);
    weatherCtx.lineTo(p.x - (p.vx / len) * p.size, p.y - (p.vy / len) * p.size);
    weatherCtx.stroke();
  } else if (p.shape === 'blob') {
    const g = weatherCtx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size);
    g.addColorStop(0, p.color);
    g.addColorStop(1, p.color + '00'); // same color, fully transparent: a soft edge
    weatherCtx.fillStyle = g;
    disc(weatherCtx, p.x, p.y, p.size);
  } else if (p.shape === 'glow') {
    weatherCtx.fillStyle = p.color;
    weatherCtx.globalAlpha = a * 0.28; // faint halo first, then the bright core on top
    disc(weatherCtx, p.x, p.y, p.size * 3.5);
    weatherCtx.globalAlpha = a;
    disc(weatherCtx, p.x, p.y, p.size);
  } else {
    weatherCtx.fillStyle = p.color;
    disc(weatherCtx, p.x, p.y, p.size);
  }
}

function drawBurst(p) {
  const fade = p.life / p.maxLife;
  burstCtx.globalAlpha = fade;
  burstCtx.fillStyle = p.color;
  disc(burstCtx, p.x, p.y, p.size * (0.5 + 0.5 * fade)); // shrinks as it fades
}

function draw() {
  clearCanvases();
  focus = focusEl ? focusEl.getBoundingClientRect() : null; // one cheap read per frame
  for (const p of list) (p.kind === 'burst' ? drawBurst : drawWeather)(p);
  weatherCtx.globalAlpha = 1;
  burstCtx.globalAlpha = 1;
}

function stop() {
  cancelAnimationFrame(raf);
  raf = 0;
  if (ready) clearCanvases();
}

function frame(t) {
  const dt = Math.min(t - last, 50); // clamp: a long stall must not teleport particles
  last = t;
  list = stepParticles(list, dt, size);
  draw();
  if (list.length === 0) return stop(); // idle: no loop, no CPU
  raf = requestAnimationFrame(frame);
}

function start() {
  if (raf || document.hidden || list.length === 0) return;
  last = performance.now();
  raf = requestAnimationFrame(frame);
}

function addWeather() {
  if (!weatherCfg || document.hidden) return;
  list.push(...spawnWeatherLayers(weatherCfg, size, Math.random, roomLeft(list)));
}

export function initParticles() {
  const weather = document.getElementById('fx-weather');
  const burst = document.getElementById('fx-burst');
  if (!weather || !burst || ready) return;
  weatherCtx = weather.getContext('2d');
  burstCtx = burst.getContext('2d');
  focusEl = document.getElementById('roll-area');
  ready = true;
  resize();
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => {
    if (!ready) return;
    stop();
    list = []; // bursts are not worth resuming; weather respawns on return
    if (!document.hidden) { addWeather(); start(); }
  });
}

export function startBurst(cfg, origin, color) {
  if (!ready || document.hidden) return;
  addBurst(list, cfg, origin, Math.random, color);
  start();
}

// row = one entry of WEATHER (a layer or a list of layers), or null for none.
// Safe to call every render: the same row again is a no-op.
export function setWeatherConfig(row) {
  if (!ready || row === weatherCfg) return;
  weatherCfg = row;
  list = list.filter((p) => p.kind !== 'weather');
  addWeather();
  if (list.length) start(); else stop();
}

// Effects switched off: remove everything and forget the weather.
export function clearParticles() {
  if (!ready) return;
  list = [];
  weatherCfg = null;
  stop();
}