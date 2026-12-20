// Pure save-format logic (Milestone 8, step 1). No DOM, no localStorage, no Date.now():
// the caller passes `now` and a `catalog` (what the game currently knows about), so tests
// can use fake data. `parseSave` never throws: it returns { ok: false, reason } or { ok: true, ... }.
//
// catalog = {
//   auraKeys: Set of Aura keys, slotIds: ['left', ...], gearSlotOf(id) -> slot id or undefined,
//   potionOf(id) -> potion or undefined, biomeIds: Set, rotation: { maxDurationMs },
//   normalizeSettings(raw) -> safe Auto-Roll settings, defaultVolume: 0..1,
// }
//
// Rule for warnings: removing or fixing a value that WAS in the save is a warning, and any
// warning means the caller should back up the raw save first. A missing section is not a
// warning (it silently gets defaults), and neither is an expired timer (that is normal).
import { MAX_TIMED_POTION_DURATION_MS } from '../data/potions.js';

export const SAVE_VERSION = 1;

// MIGRATIONS[n] upgrades the data of a version-n save to version n + 1. Empty until v2 exists.
export const MIGRATIONS = {};

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isCount = (v) => Number.isSafeInteger(v) && v >= 0;
const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);

// Turns live game state into the plain object that gets stored. Copies, so later game
// changes can't alter it. Only the listed fields are saved.
export function buildSave(state, revision, now) {
  const { inv, gear } = state;
  return {
    version: SAVE_VERSION,
    revision,
    savedAt: now,
    data: {
      rollCount: state.rollCount,
      inv: {
        items: [...inv.items],
        equipped: inv.equipped,
        pending: inv.pending,
        discovered: { ...inv.discovered },
      },
      gear: { owned: [...gear.owned], slots: { ...gear.slots } },
      potionStock: { ...state.potionStock },
      buffs: state.buffs.map((b) => ({ ...b })),
      biome: state.biome ? { ...state.biome } : null,
      autoRoll: { ...state.autoRoll },
      sound: { ...state.sound },
      effects: { ...state.effects },
    },
  };
}

// ---------- validation helpers ----------

function createReport() {
  const warnings = [];
  let dropped = 0;
  return {
    warnings,
    get dropped() { return dropped; },
    warn(message, removed = 0) { warnings.push(message); dropped += removed; },
  };
}

// An optional object section: missing -> undefined (defaults), wrong type -> warning + undefined.
function sectionOf(data, key, rep) {
  const v = data[key];
  if (v === undefined) return undefined;
  if (isObject(v)) return v;
  rep.warn(`${key}: not an object, reset to default`);
  return undefined;
}

function listOf(v, label, rep) {
  if (v === undefined) return [];
  if (Array.isArray(v)) return v;
  rep.warn(`${label}: not a list, reset to empty`);
  return [];
}

function keepKnown(list, isKnown, label, rep) {
  const kept = list.filter((id) => typeof id === 'string' && isKnown(id));
  const removed = list.length - kept.length;
  if (removed > 0) rep.warn(`${label}: removed ${removed} unknown entr${removed === 1 ? 'y' : 'ies'}`, removed);
  return kept;
}

function oneKnown(v, isKnown, label, rep) {
  if (v === undefined || v === null) return null;
  if (typeof v === 'string' && isKnown(v)) return v;
  rep.warn(`${label}: unknown value removed`, 1);
  return null;
}

// ---------- sections ----------

function parseInv(data, catalog, rep) {
  const src = sectionOf(data, 'inv', rep) ?? {};
  const known = (key) => catalog.auraKeys.has(key);
  const items = keepKnown(listOf(src.items, 'inv.items', rep), known, 'inv.items', rep);
  const equipped = oneKnown(src.equipped, known, 'inv.equipped', rep);
  const pending = oneKnown(src.pending, known, 'inv.pending', rep);

  const discovered = {};
  if (src.discovered !== undefined && !isObject(src.discovered)) {
    rep.warn('inv.discovered: not an object, reset to empty');
  } else {
    let bad = 0;
    for (const [key, times] of Object.entries(src.discovered ?? {})) {
      if (known(key) && Number.isSafeInteger(times) && times >= 1) discovered[key] = times;
      else bad++;
    }
    if (bad > 0) rep.warn(`inv.discovered: removed ${bad} invalid entr${bad === 1 ? 'y' : 'ies'}`, bad);
  }

  // Anything you hold must count as discovered, or the Index would contradict the bag.
  let restored = 0;
  for (const key of [...items, equipped, pending]) {
    if (key !== null && !(discovered[key] >= 1)) { discovered[key] = 1; restored++; }
  }
  if (restored > 0) rep.warn(`inv.discovered: restored ${restored} held Aura(s) missing from the Index`);

  return { items, equipped, pending, discovered };
}

function parseGear(data, catalog, rep) {
  const src = sectionOf(data, 'gear', rep) ?? {};
  const slots = Object.fromEntries(catalog.slotIds.map((id) => [id, null]));
  const seen = new Set();
  const misplaced = [];
  let removed = 0;
  const isGear = (id) => typeof id === 'string' && catalog.gearSlotOf(id) !== undefined && !seen.has(id);

  if (src.slots !== undefined && !isObject(src.slots)) rep.warn('gear.slots: not an object, reset to empty');
  // Equipped items first: an item that is both equipped and in the bag stays equipped.
  for (const [slot, id] of Object.entries(isObject(src.slots) ? src.slots : {})) {
    if (id === null || id === undefined) continue;
    if (!isGear(id)) { removed++; continue; }
    seen.add(id);
    if (Object.hasOwn(slots, slot) && catalog.gearSlotOf(id) === slot) slots[slot] = id;
    else misplaced.push(id); // a real item in a slot that no longer fits: keep it in the bag
  }

  const owned = [];
  for (const id of listOf(src.owned, 'gear.owned', rep)) {
    if (isGear(id)) { seen.add(id); owned.push(id); } else removed++;
  }
  owned.push(...misplaced);

  if (removed > 0) rep.warn(`gear: removed ${removed} unknown or duplicate item(s)`, removed);
  if (misplaced.length > 0) rep.warn(`gear: moved ${misplaced.length} item(s) from an invalid slot to the bag`);
  return { owned, slots };
}

function parseStock(data, catalog, rep) {
  const src = data.potionStock;
  if (src === undefined) return {};
  if (!isObject(src)) { rep.warn('potionStock: not an object, reset to empty'); return {}; }
  const stock = {};
  let bad = 0;
  for (const [id, count] of Object.entries(src)) {
    if (!catalog.potionOf(id)) bad++;
    else if (count === 0) continue; // an empty stack is simply no stack
    else if (Number.isSafeInteger(count) && count > 0) stock[id] = count;
    else bad++;
  }
  if (bad > 0) rep.warn(`potionStock: removed ${bad} invalid entr${bad === 1 ? 'y' : 'ies'}`, bad);
  return stock;
}

function parseBuffs(data, catalog, now, rep) {
  const out = [];
  const seen = new Set();
  let removed = 0;
  let capped = 0;
  for (const b of listOf(data.buffs, 'buffs', rep)) {
    const potion = isObject(b) && typeof b.id === 'string' ? catalog.potionOf(b.id) : undefined;
    if (!potion || seen.has(b.id)) { removed++; continue; }
    if (potion.durationMs !== undefined) { // timed: needs expiresAt
      if (!isNumber(b.expiresAt)) { removed++; continue; }
      if (b.expiresAt <= now) continue; // expired while away: normal, not a repair
      seen.add(b.id);
      const latest = now + (catalog.maxTimedPotionDurationMs ?? MAX_TIMED_POTION_DURATION_MS);
      if (b.expiresAt > latest) capped++;
      out.push({ id: b.id, expiresAt: Math.min(b.expiresAt, latest) });
    } else { // single-use: needs rollsLeft
      if (!Number.isSafeInteger(b.rollsLeft)) { removed++; continue; }
      if (b.rollsLeft <= 0) continue; // already spent
      seen.add(b.id);
      const max = potion.charges ?? Infinity;
      if (b.rollsLeft > max) capped++;
      out.push({ id: b.id, rollsLeft: Math.min(b.rollsLeft, max) });
    }
  }
  if (removed > 0) rep.warn(`buffs: removed ${removed} invalid or unknown buff(s)`, removed);
  if (capped > 0) rep.warn(`buffs: shortened ${capped} buff(s) that were longer than possible`);
  return out;
}

// An expired biome is kept as it is: syncBiome in the game replaces it at startup.
function parseBiome(data, catalog, now, rep) {
  const b = data.biome;
  if (b === undefined || b === null) return null;
  if (!isObject(b) || typeof b.id !== 'string' || !catalog.biomeIds.has(b.id) || !isNumber(b.endsAt)) {
    rep.warn('biome: invalid, a new biome will start', 1);
    return null;
  }
  const latest = now + catalog.rotation.maxDurationMs;
  if (b.endsAt > latest) {
    rep.warn('biome: end time was too far ahead, shortened');
    return { id: b.id, endsAt: latest };
  }
  return { id: b.id, endsAt: b.endsAt };
}

function parseAutoRoll(data, catalog, rep) {
  const src = sectionOf(data, 'autoRoll', rep);
  const settings = catalog.normalizeSettings(src);
  for (const [key, value] of Object.entries(settings)) {
    if (src?.[key] !== undefined && src[key] !== value) {
      rep.warn(`autoRoll.${key}: invalid value replaced`);
      break; // one warning is enough
    }
  }
  return settings;
}

function parseSound(data, catalog, rep) {
  const src = sectionOf(data, 'sound', rep) ?? {};
  let enabled = false;
  if (src.enabled !== undefined) {
    if (typeof src.enabled === 'boolean') enabled = src.enabled;
    else rep.warn('sound.enabled: not true or false, set to off');
  }
  let volume = catalog.defaultVolume;
  if (src.volume !== undefined) {
    if (isNumber(src.volume)) {
      volume = Math.min(1, Math.max(0, src.volume));
      if (volume !== src.volume) rep.warn('sound.volume: out of range, limited to 0 to 1');
    } else {
      rep.warn('sound.volume: not a number, default used');
    }
  }
  return { enabled, volume };
}

function parseEffects(data, rep) {
  const src = sectionOf(data, 'effects', rep) ?? {};
  if (src.enabled === undefined) return { enabled: true };
  if (typeof src.enabled === 'boolean') return { enabled: src.enabled };
  rep.warn('effects.enabled: not true or false, set to on');
  return { enabled: true };
}

// ---------- entry point ----------

const corrupt = (detail) => ({ ok: false, reason: 'corrupt', detail });

// `raw` is the stored text. `options` exists so tests can fake a newer game version.
export function parseSave(raw, catalog, now, { migrations = MIGRATIONS, version = SAVE_VERSION } = {}) {
  let doc;
  try { doc = JSON.parse(raw); } catch { return corrupt('not valid JSON'); }
  if (!isObject(doc)) return corrupt('not an object');
  if (!Number.isSafeInteger(doc.version) || doc.version < 1) return corrupt('missing or invalid version');
  if (doc.version > version) return { ok: false, reason: 'newer-version', version: doc.version };
  if (!isObject(doc.data)) return corrupt('missing data');

  let data = doc.data;
  for (let v = doc.version; v < version; v++) {
    if (typeof migrations[v] !== 'function') return corrupt(`no migration from version ${v}`);
    try { data = migrations[v](data); } catch { return corrupt(`migration from version ${v} failed`); }
    if (!isObject(data)) return corrupt(`migration from version ${v} gave no data`);
  }

  const rep = createReport();
  let rollCount = 0;
  if (data.rollCount !== undefined) {
    if (isCount(data.rollCount)) rollCount = data.rollCount;
    else rep.warn('rollCount: invalid, set to 0');
  }
  let revision = 0;
  if (doc.revision !== undefined) {
    if (isCount(doc.revision)) revision = doc.revision;
    else rep.warn('revision: invalid, set to 0');
  }

  const state = {
    rollCount,
    inv: parseInv(data, catalog, rep),
    gear: parseGear(data, catalog, rep),
    potionStock: parseStock(data, catalog, rep),
    buffs: parseBuffs(data, catalog, now, rep),
    biome: parseBiome(data, catalog, now, rep),
    autoRoll: parseAutoRoll(data, catalog, rep),
    sound: parseSound(data, catalog, rep),
    effects: parseEffects(data, rep),
  };

  return {
    ok: true,
    state,
    revision,
    savedAt: isNumber(doc.savedAt) ? doc.savedAt : null,
    migratedFrom: doc.version < version ? doc.version : null,
    warnings: rep.warnings,
    dropped: rep.dropped,
    needsBackup: rep.warnings.length > 0, // caller: back up the raw text BEFORE using `state`
  };
}