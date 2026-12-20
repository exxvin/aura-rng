import { AURAS } from './data/auras.js';
import { TIERS } from './data/tiers.js';
import { INVENTORY_CAPACITY, AUTO_ROLL } from './data/config.js';
import { SLOTS, EQUIPMENT } from './data/equipment.js';
import { RECIPES } from './data/recipes.js';
import { MAX_TIMED_POTION_DURATION_MS, POTIONS, POTION_RECIPES } from './data/potions.js';
import { BIOMES, BIOME_ROTATION } from './data/biomes.js';
import { DEFAULT_VOLUME } from './data/sounds.js';
import { validateContent } from './logic/validate.js';
import { createPlayer, performBuffedRoll } from './logic/roll.js';
import { getTotalLuck } from './logic/luck.js';
import { getCollection, cardKind, isExclusive } from './logic/collection.js';
import {
  createInventory, receiveAura, storePending, trashPending,
  equipPending, equipFromInventory, trashFromInventory,
} from './logic/inventory.js';
import { createGear, equipGear, unequipGear, getGearEffects, hasGear } from './logic/equipment.js';
import { craft, craftPotion, getIngredientStatus, validateCraftingData } from './logic/crafting.js';
import { applyGearEffects } from './logic/playerStats.js';
import { drinkPotion, applyBuffsToPlayer, pruneExpired } from './logic/buffs.js';
import { initialBiome, syncBiome, biomeOf, poolForBiome, applyBiomeEffects } from './logic/biomes.js';
import { normalizeSettings, canRollNow, decideAutoAction, getRollInterval } from './logic/autoRoll.js';
import { initModals, openModal } from './ui/modals.js';
import { initEffects, playReveal, setWeather, getEffectsEnabled, restoreEffectsEnabled } from './ui/effects.js';
import {
  recordAutoRollSuccess, startAutoSound, stopAutoSound, getSoundEnabled, getVolume, restoreSound,
} from './ui/audio.js';
import { createSaver, getBrowserStorage } from './save.js';

// UI tuning (presentation only, no game rules).
const HISTORY_SIZE = 6;  // how many recent rolls the strip shows
const GLOW_MAX_LOG = 6;  // an Aura at 1 in 1,000,000 or rarer gets the full glow

const $ = (id) => document.getElementById(id);
const fmt = (n) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
const tierById = new Map(TIERS.map((t) => [t.id, t]));
const sortedTiers = [...TIERS].sort((a, b) => a.order - b.order);

// One place that decides how an Aura is identified in the inventory.
const auraKey = (a) => a.id ?? a.name;
const auraByKey = new Map(AURAS.map((a) => [auraKey(a), a]));

// Gear lookups (data -> small helper functions the logic files ask for).
const gearById = new Map(EQUIPMENT.map((e) => [e.id, e]));
const slotOf = (id) => gearById.get(id).slot;
const effectsOf = (id) => gearById.get(id).effects;
const tierOf = (key) => auraByKey.get(key).tier;

// Potion and biome lookups, same idea.
const potionById = new Map(POTIONS.map((p) => [p.id, p]));
const potionOf = (id) => potionById.get(id);
const biomeNameById = new Map(BIOMES.map((b) => [b.id, b.name]));

const EFFECT_LABELS = { luck: 'Luck', bonusBoost: 'Bonus', rollSpeed: 'Speed' };

const REASONS = {
  full: 'Inventory is full. Trash something first.',
  pending: 'Decide on your current Aura first.',
  'nothing-pending': 'No Aura to act on.',
  'bad-index': 'That item no longer exists.',
  'missing-materials': 'Not enough stored Auras for that recipe.',
  owned: 'You already own that item.',
  'not-owned': 'You do not own that item.',
  'bad-slot': 'That item has no valid slot.',
  'empty-slot': 'That slot is already empty.',
  'no-potion': 'You have none of that potion.',
  'already-active': 'That potion is already active.',
};

const player = createPlayer();
let inv = createInventory(INVENTORY_CAPACITY);
let gear = createGear(SLOTS.map((s) => s.id));
let potionStock = {};  // { potionId: count } crafted potions not yet drunk
let buffs = [];        // active potion effects: { id, expiresAt } or { id, rollsLeft }
let biome = initialBiome(Date.now()); // current biome: { id, endsAt }. Separate from buffs.
let lastRoll = null;
let shownRoll = 0;     // roll number whose card was last drawn, so only a NEW roll animates
let shownAutoRoll = 0; // same idea, for the read-only card shown during Auto-Roll
let rollHistory = [];  // UI-only: newest first, never saved, not part of inv or player
let inventorySelection = null;
let inventoryCategory = 'regular';
let inventorySort = 'oldest';

// Auto-Roll state. `on` is the only user-facing state; stopping for a reason
// (valuable Aura, full bag, error) is just "turn OFF + remember the message".
// Plain data, so M8 can save it later. Settings are filled in after the data check.
const autoRoll = { on: false, timer: null, message: '', lastAction: '', soundSession: 0 };
let settings = null;

// Builds an element; textContent (not innerHTML) so data can never inject markup.
function el(tag, props = {}) {
  return Object.assign(document.createElement(tag), props);
}

const tierLine = (a) => `${tierById.get(a.tier).name} · 1 in ${fmt(a.baseRarity)}`;
const slotName = (slotId) => SLOTS.find((s) => s.id === slotId)?.name ?? slotId;
const needsText = (status) => status.map((s) => `${tierById.get(s.tier).name} ${s.have}/${s.need}`).join(' · ');

// The player as seen by a roll RIGHT NOW: gear + biome + active potions. A copy, never saved.
// Used by the stats and the Auto-Roll interval, so the screen matches what rolls will use.
const effectivePlayer = (now = Date.now()) => applyBuffsToPlayer(player, buffs, now, potionOf);

// Starts a new biome if the current one has ended, then puts the biome's Luck on the player.
// Called at the start of every roll, every render and every ticker beat, so no part of the
// game can ever use a biome that has already ended. Returns true if the biome changed.
function syncWorld(now) {
  const result = syncBiome(biome, now);
  biome = result.state;
  applyBiomeEffects(player, biomeOf(biome));
  return result.changed;
}

// "4:32 left"
function timeLeftText(endsAt, now) {
  const s = Math.max(0, Math.ceil((endsAt - now) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} left`;
}

// Gives an element its Aura color and a 0-1 glow strength (rarer = stronger).
// CSS does the rest through var(--aura) and var(--glow).
function setAuraStyle(node, aura) {
  const glow = Math.min(1, Math.max(0, Math.log10(aura.baseRarity) / GLOW_MAX_LOG));
  node.style.setProperty('--aura', aura.visual.color);
  node.style.setProperty('--glow', glow.toFixed(2));
}

// className picks the look: '' = primary, 'btn-secondary', 'btn-danger'.
function button(label, onClick, className = '') {
  const b = el('button', { type: 'button', textContent: label, className });
  b.addEventListener('click', onClick);
  return b;
}

function actions(...buttons) {
  const div = el('div', { className: 'actions' });
  div.append(...buttons);
  return div;
}

function effectChips(effects) {
  const wrap = el('div', { className: 'chips' });
  for (const [key, value] of Object.entries(effects)) {
    wrap.append(el('span', { className: 'chip-effect', textContent: `${EFFECT_LABELS[key] ?? key} x${fmt(value)}` }));
  }
  return wrap;
}

// Messages live in several places now (roll area + each modal), because an
// open modal covers the roll area. Write the same text to all of them.
function showMessage(text) {
  for (const node of document.querySelectorAll('.message')) node.textContent = text;
}

// Runs any logic action. Results may carry `inventory`, `gear`, `stock`, `buffs`.
// On failure nothing changes; show why.
function apply(result) {
  if (!result.ok) {
    showMessage(REASONS[result.reason] ?? 'Action failed.');
    return;
  }
  if (result.inventory) inv = result.inventory;
  if (result.gear) gear = result.gear;
  if (result.stock) potionStock = result.stock;
  if (result.buffs) buffs = result.buffs;
  markDirty();
  showMessage('');
  autoRoll.message = ''; // any successful action means you dealt with the stop reason
  renderAll();
}

// Shared by the Crafting modal and the sidebar badge, so they never disagree.
function craftStatus(recipe) {
  const status = getIngredientStatus(inv, recipe, tierOf);
  const owned = hasGear(gear, recipe.result);
  return { status, owned, canCraft: !owned && status.every((s) => s.have >= s.need) };
}

// Remembers the roll for the history strip. performRoll already gives us
// everything we need, so the roll system itself is untouched.
function recordRoll(roll) {
  const entry = { key: auraKey(roll.aura), rollNumber: roll.rollNumber, luck: roll.luck, bonus: roll.bonus };
  rollHistory = [entry, ...rollHistory].slice(0, HISTORY_SIZE);
}

// Collection index. What a card may show comes from cardKind (pure, tested):
//   full    = everything, plus the biome tag for exclusive Auras
//   locked  = undiscovered normal Aura: tier and odds, as before
//   special = undiscovered EXCLUSIVE Aura: only "???" and a muted tag. No name, tier, odds or biome.
function renderIndex() {
  const { entries, found, total } = getCollection(AURAS, inv.discovered, auraKey);
  $('count').textContent = `(${found}/${total} discovered)`;
  $('aura-list').replaceChildren(
    ...entries.map((entry) => {
      const { aura, timesRolled } = entry;
      const kind = cardKind(entry);
      const li = el('li', { className: kind === 'full' ? 'card' : kind === 'special' ? 'card locked special' : 'card locked' });
      if (kind === 'full') {
        li.style.setProperty('--aura', aura.visual.color);
        li.append(
          el('h3', { textContent: aura.name }),
          el('div', { className: 'tier', textContent: tierLine(aura) }),
        );
        if (isExclusive(aura)) {
          const names = aura.biomes.map((id) => biomeNameById.get(id) ?? id).join(', ');
          li.append(el('p', { className: 'muted biome-tag', textContent: `Biome: ${names}` }));
        }
        li.append(
          el('p', { textContent: aura.description }),
          el('p', { className: 'muted', textContent: `Rolled ×${fmt(timesRolled)}` }),
        );
      } else if (kind === 'special') {
        li.append(
          el('h3', { textContent: '???' }),
          el('div', { className: 'tier', textContent: '??? • Special' }),
        );
      } else {
        li.append(
          el('h3', { textContent: '???' }),
          el('div', { className: 'tier', textContent: tierLine(aura) }),
          el('p', { textContent: 'Not discovered yet.' }),
        );
      }
      return li;
    }),
  );
}

function renderStats() {
  const now = Date.now();
  const eff = effectivePlayer(now); // gear + biome + potions
  $('roll-count').textContent = fmt(player.rollCount);
  $('luck').textContent = `x${fmt(getTotalLuck(eff, player.rollCount + 1))}`;
  // Effective speed = base interval / real interval, so the minimum-interval cap is respected.
  const interval = getRollInterval(eff);
  $('speed').textContent = `x${fmt(AUTO_ROLL.baseIntervalMs / interval)}`;
  $('speed').title = `Auto-Roll interval: ${fmt(interval / 1000)}s`;
}

function renderBadges() {
  const full = inv.items.length >= inv.capacity;
  $('badge-inventory').textContent = `${inv.items.length}/${inv.capacity}`;
  $('badge-inventory').classList.toggle('badge-warn', full);

  const { found, total } = getCollection(AURAS, inv.discovered, auraKey);
  $('badge-index').textContent = `${found}/${total}`;

  const ready = RECIPES.filter((r) => craftStatus(r).canCraft).length;
  $('badge-crafting').hidden = ready === 0;
  $('badge-crafting').textContent = `${ready} ready`;
}

function renderPending() {
  const box = $('result');
  // While Auto-Roll runs, each roll is handled instantly, so nothing is pending.
  // Show the last roll read-only instead of an empty card.
  const autoShown = inv.pending === null && autoRoll.on && lastRoll !== null;
  if (inv.pending === null && !autoShown) {
    box.replaceChildren(el('div', { className: 'result-empty', textContent: 'Roll to get an Aura.' }));
    return;
  }
  const aura = autoShown ? lastRoll.aura : auraByKey.get(inv.pending);
  const luckText = lastRoll
    ? `Rolled with Luck x${fmt(lastRoll.luck)}${lastRoll.bonus ? ` (${lastRoll.bonus.name})` : ''}`
    : '';

  // Fade in only for a brand-new roll, not when a modal action redraws the page.
  // The two card kinds track their own "last drawn" roll so neither hides the other's fade.
  let isNew;
  if (autoShown) {
    isNew = lastRoll.rollNumber !== shownAutoRoll;
    shownAutoRoll = lastRoll.rollNumber;
  } else {
    isNew = lastRoll !== null && lastRoll.rollNumber !== shownRoll;
    if (lastRoll) shownRoll = lastRoll.rollNumber;
  }

  const card = el('div', { className: `result aura-accent${isNew ? ' is-new' : ''}` });
  setAuraStyle(card, aura);
  card.append(
    el('h3', { textContent: aura.name }),
    el('div', { className: 'tier', textContent: tierLine(aura) }),
    el('p', { className: 'muted', textContent: luckText }),
    autoShown
      ? el('p', { className: 'muted', textContent: autoRoll.lastAction })
      : actions(
          button('Equip', () => apply(equipPending(inv))),                          // primary
          button('Store', () => apply(storePending(inv)), 'btn-secondary'),         // neutral
          button('Trash', () => apply(trashPending(inv)), 'btn-danger'),            // destructive
        ),
  );
  box.replaceChildren(card);
}

function renderHistory() {
  const list = $('roll-history');
  if (rollHistory.length === 0) {
    list.replaceChildren(el('li', { className: 'history-empty', textContent: 'Your rolls will appear here.' }));
    return;
  }
  list.replaceChildren(
    ...rollHistory.map((r) => {
      const aura = auraByKey.get(r.key);
      const bonusText = r.bonus ? ` (${r.bonus.name})` : '';
      const li = el('li', {
        className: 'hist-chip',
        title: `${tierById.get(aura.tier).name} · roll #${fmt(r.rollNumber)} · Luck x${fmt(r.luck)}${bonusText}`,
      });
      li.style.setProperty('--aura', aura.visual.color);
      li.append(
        el('span', { className: 'hist-dot' }),
        el('span', { textContent: aura.name }),
        el('span', { className: 'hist-odds', textContent: `1 in ${fmt(aura.baseRarity)}` }),
      );
      return li;
    }),
  );
}

function renderEquipped() {
  const box = $('equipped');
  if (inv.equipped === null) {
    box.className = '';
    box.replaceChildren(el('p', { className: 'muted', textContent: 'Nothing equipped.' }));
    return;
  }
  const aura = auraByKey.get(inv.equipped);
  box.className = 'equipped-aura aura-accent';
  setAuraStyle(box, aura);
  box.replaceChildren(
    el('h3', { textContent: aura.name }),
    el('div', { className: 'tier', textContent: tierLine(aura) }),
  );
}

function renderInventory() {
  const entries = inv.items.map((key, index) => ({ index, aura: auraByKey.get(key) }));
  const categoryEntries = entries.filter(({ aura }) => (isExclusive(aura) ? 'special' : 'regular') === inventoryCategory);
  const query = $('inv-search').value.trim().toLocaleLowerCase();
  const visibleEntries = categoryEntries.filter(({ aura }) => (
    !query
    || aura.name.toLocaleLowerCase().includes(query)
    || tierById.get(aura.tier).name.toLocaleLowerCase().includes(query)
  ));
  if (inventorySort === 'rarity') visibleEntries.sort((a, b) => a.aura.baseRarity - b.aura.baseRarity || a.index - b.index);
  if (inventorySort === 'name') visibleEntries.sort((a, b) => a.aura.name.localeCompare(b.aura.name) || a.index - b.index);

  $('inv-count').textContent = `(${inv.items.length}/${inv.capacity})`;
  const counts = entries.reduce((result, { aura }) => {
    result[isExclusive(aura) ? 'special' : 'regular']++;
    return result;
  }, { regular: 0, special: 0 });
  $('inv-regular-count').textContent = counts.regular;
  $('inv-special-count').textContent = counts.special;
  for (const category of ['regular', 'special']) {
    const tab = $(`inv-tab-${category}`);
    const active = inventoryCategory === category;
    tab.setAttribute('aria-selected', String(active));
    tab.classList.toggle('active', active);
  }

  if (!visibleEntries.some(({ index }) => index === inventorySelection)) {
    inventorySelection = visibleEntries[0]?.index ?? null;
  }
  const selectedKey = inventorySelection === null ? null : inv.items[inventorySelection];
  const selectedAura = selectedKey === undefined ? null : auraByKey.get(selectedKey);
  const preview = $('inv-preview');
  const info = $('inv-info');
  if (selectedAura) {
    preview.replaceChildren(
      el('span', { className: 'inventory-orb', 'aria-hidden': 'true' }),
      el('h4', { textContent: selectedAura.name }),
      el('div', { className: 'tier', textContent: tierLine(selectedAura) }),
    );
    setAuraStyle(preview, selectedAura);
    info.replaceChildren(
      el('p', { className: 'inventory-kind', textContent: isExclusive(selectedAura) ? 'Special Aura' : 'Regular Aura' }),
      el('p', { textContent: selectedAura.description }),
      el('p', { className: 'muted', textContent: `${inv.items.filter((key) => key === selectedKey).length} stored` }),
    );
  } else {
    preview.replaceChildren(el('p', { className: 'muted', textContent: 'No Aura selected.' }));
    info.replaceChildren(el('p', { className: 'muted', textContent: inv.items.length ? 'No Auras match the current filters.' : 'Your Inventory is empty.' }));
  }
  $('inv-equip').disabled = inventorySelection === null;
  $('inv-trash').disabled = inventorySelection === null;

  const list = $('inv-list');
  list.setAttribute('aria-labelledby', `inv-tab-${inventoryCategory}`);
  if (visibleEntries.length === 0) {
    const message = inv.items.length === 0 ? 'No Auras stored yet.' : 'No Auras match these filters.';
    list.replaceChildren(el('li', { className: 'inventory-empty muted', textContent: message }));
    return;
  }
  list.replaceChildren(
    ...visibleEntries.map(({ index, aura }) => {
      const card = el('button', { type: 'button', className: 'inventory-item aura-accent' });
      card.setAttribute('aria-pressed', String(index === inventorySelection));
      card.setAttribute('aria-label', `${aura.name}, ${tierLine(aura)}${isExclusive(aura) ? ', Special' : ''}`);
      setAuraStyle(card, aura);
      card.append(
        el('h3', { textContent: aura.name }),
        el('div', { className: 'tier', textContent: tierLine(aura) }),
      );
      if (isExclusive(aura)) card.append(el('span', { className: 'inventory-item-kind', textContent: 'Special' }));
      card.addEventListener('click', () => {
        inventorySelection = index;
        renderInventory();
      });
      const li = el('li');
      li.append(card);
      return li;
    }),
  );
}

function actOnSelectedInventory(action) {
  if (inventorySelection === null) return;
  const index = inventorySelection;
  const result = action(inv, index);
  if (result.ok) inventorySelection = Math.min(index, result.inventory.items.length - 1);
  apply(result);
}

function initInventoryControls() {
  const tabs = [...document.querySelectorAll('[data-inventory-category]')];
  for (const [index, tab] of tabs.entries()) {
    tab.addEventListener('click', () => {
      inventoryCategory = tab.dataset.inventoryCategory;
      renderInventory();
    });
    tab.addEventListener('keydown', (event) => {
      const next = event.key === 'ArrowRight' ? tabs[(index + 1) % tabs.length]
        : event.key === 'ArrowLeft' ? tabs[(index - 1 + tabs.length) % tabs.length]
          : event.key === 'Home' ? tabs[0]
            : event.key === 'End' ? tabs[tabs.length - 1]
              : null;
      if (!next) return;
      event.preventDefault();
      next.focus();
      next.click();
    });
  }
  $('inv-search').addEventListener('input', renderInventory);
  $('inv-sort').addEventListener('change', (event) => {
    inventorySort = event.target.value;
    renderInventory();
  });
  $('inv-equip').addEventListener('click', () => actOnSelectedInventory(equipFromInventory));
  $('inv-trash').addEventListener('click', () => actOnSelectedInventory(trashFromInventory));
}

function renderGear() {
  $('gear-slots').replaceChildren(
    ...SLOTS.map((slot) => {
      const id = gear.slots[slot.id];
      const li = el('li');
      if (id === null) {
        // Empty slot = one big button that opens Crafting (reuses openModal).
        const btn = el('button', { type: 'button', className: 'gear-empty' });
        btn.setAttribute('aria-label', `${slot.name}: empty. Open Crafting.`);
        btn.append(
          el('span', { className: 'slot-label', textContent: slot.name }),
          el('span', { className: 'gear-empty-title', textContent: 'Empty' }),
          el('span', { className: 'gear-empty-hint', textContent: 'Craft gear →' }),
        );
        btn.addEventListener('click', () => openModal('crafting'));
        li.append(btn);
      } else {
        const item = gearById.get(id);
        li.className = 'slot';
        li.append(
          el('div', { className: 'slot-label', textContent: slot.name }),
          el('h3', { textContent: item.name }),
          effectChips(item.effects),
          actions(button('Unequip', () => apply(unequipGear(gear, slot.id)), 'btn-secondary')),
        );
      }
      return li;
    }),
  );

  const bag = $('gear-bag');
  if (gear.owned.length === 0) {
    bag.replaceChildren(el('li', { className: 'muted', textContent: 'No spare gear. Craft some in Crafting.' }));
    return;
  }
  bag.replaceChildren(
    ...gear.owned.map((id) => {
      const item = gearById.get(id);
      const li = el('li', { className: 'slot' });
      li.append(
        el('div', { className: 'slot-label', textContent: slotName(item.slot) }),
        el('h3', { textContent: item.name }),
        effectChips(item.effects),
        el('p', { className: 'muted', textContent: item.description }),
        actions(button('Equip', () => apply(equipGear(gear, id, slotOf)))),
      );
      return li;
    }),
  );
}

function renderCrafting() {
  $('recipe-list').replaceChildren(
    ...RECIPES.map((recipe) => {
      const item = gearById.get(recipe.result);
      const { status, owned, canCraft } = craftStatus(recipe);

      const craftBtn = button(
        owned ? 'Owned' : 'Craft',
        () => apply(craft(inv, gear, recipe, tierOf)),
        owned ? 'btn-secondary' : '',
      );
      craftBtn.disabled = !canCraft;

      const li = el('li', { className: 'slot' });
      li.append(
        el('div', { className: 'slot-label', textContent: slotName(item.slot) }),
        el('h3', { textContent: item.name }),
        effectChips(item.effects),
        el('p', { className: 'muted', textContent: `Needs: ${needsText(status)}` }),
        actions(craftBtn),
      );
      return li;
    }),
  );
}

// Potion recipes: unlike gear, you can craft the same potion again and again.
function renderPotionCrafting() {
  $('potion-recipe-list').replaceChildren(
    ...POTION_RECIPES.map((recipe) => {
      const potion = potionById.get(recipe.result);
      const status = getIngredientStatus(inv, recipe, tierOf);
      const craftBtn = button('Craft', () => apply(craftPotion(inv, potionStock, recipe, tierOf)));
      craftBtn.disabled = !status.every((s) => s.have >= s.need);

      const li = el('li', { className: 'slot' });
      li.append(
        el('h3', { textContent: potion.name }),
        effectChips({ [potion.effect]: potion.multiplier }),
        el('p', { className: 'muted', textContent: potion.description }),
        el('p', { className: 'muted', textContent: `Needs: ${needsText(status)}` }),
        actions(craftBtn),
      );
      return li;
    }),
  );
}

// Potions modal: what you own, with a Drink button each.
function renderPotions() {
  const owned = POTIONS.filter((p) => (potionStock[p.id] ?? 0) > 0);
  const total = owned.reduce((sum, p) => sum + potionStock[p.id], 0);
  $('badge-potions').hidden = total === 0;
  $('badge-potions').textContent = String(total);

  const list = $('potion-stock');
  if (owned.length === 0) {
    list.replaceChildren(el('li', { className: 'muted', textContent: 'No potions. Craft some in Crafting.' }));
    return;
  }
  list.replaceChildren(
    ...owned.map((p) => {
      const li = el('li', { className: 'slot' });
      li.append(
        el('h3', { textContent: `${p.name} ×${fmt(potionStock[p.id])}` }),
        effectChips({ [p.effect]: p.multiplier }),
        el('p', { className: 'muted', textContent: p.description }),
        actions(button('Drink', () => apply(drinkPotion(potionStock, buffs, p, Date.now())))),
      );
      return li;
    }),
  );
}

// "4:32 left" for timed potions, "Next roll" for single-use ones.
function buffTimeText(b, now) {
  if (b.rollsLeft !== undefined) return b.rollsLeft === 1 ? 'Next roll' : `Next ${b.rollsLeft} rolls`;
  return timeLeftText(b.expiresAt, now);
}

// Active potions panel. Redrawn on actions; the 1-second ticker only edits the time text.
function renderBuffs() {
  const now = Date.now();
  const live = pruneExpired(buffs, now).filter((b) => potionById.has(b.id));
  const list = $('buff-list');
  if (live.length === 0) {
    list.replaceChildren(el('li', { className: 'muted', textContent: 'No active potions.' }));
    return;
  }
  list.replaceChildren(
    ...live.map((b) => {
      const potion = potionById.get(b.id);
      const time = el('p', { className: 'muted buff-time', textContent: buffTimeText(b, now) });
      time.dataset.id = b.id;
      const li = el('li', { className: 'slot' });
      li.append(
        el('h3', { textContent: potion.name }),
        effectChips({ [potion.effect]: potion.multiplier }),
        time,
      );
      return li;
    }),
  );
}

// Current biome banner: name, Luck, countdown. It says nothing about which Auras live where.
function renderBiome() {
  const b = biomeOf(biome);
  setWeather(b.id); // Milestone 7b: same biome again does nothing, so it is safe every render
  const banner = $('biome-banner');
  banner.title = b.description;
  banner.replaceChildren(
    el('h3', { textContent: b.name }),
    effectChips({ luck: b.luckMultiplier }),
    el('p', { className: 'muted biome-time', id: 'biome-time', textContent: timeLeftText(biome.endsAt, Date.now()) }),
  );
}

// Runs once per second, completely separate from the Auto-Roll timer.
// Normally it only edits countdown text. If the biome changed or a potion expired,
// it redraws only that panel plus the stats (never the whole page).
function tickWorld() {
  const now = Date.now();
  const biomeChanged = syncWorld(now);
  const live = pruneExpired(buffs, now);
  const buffsChanged = live.length !== buffs.length;
  if (buffsChanged) buffs = live;

  if (biomeChanged || buffsChanged) {
    if (biomeChanged) renderBiome();
    if (buffsChanged) renderBuffs();
    renderStats();
    return;
  }
  $('biome-time').textContent = timeLeftText(biome.endsAt, now);
  for (const node of document.querySelectorAll('.buff-time')) {
    const b = buffs.find((x) => x.id === node.dataset.id);
    if (b) node.textContent = buffTimeText(b, now);
  }
}

// The toggle button, its status line, and the manual Roll button.
// Manual Roll is off while Auto-Roll runs, and while an Aura is waiting.
function renderAutoRoll() {
  const btn = $('auto-btn');
  btn.textContent = autoRoll.on ? 'AUTO-ROLL: ON' : 'AUTO-ROLL: OFF';
  btn.classList.toggle('auto-on', autoRoll.on);
  btn.setAttribute('aria-pressed', String(autoRoll.on));
  $('auto-status').textContent = autoRoll.message;
  $('roll-btn').disabled = autoRoll.on || inv.pending !== null;
}

// Settings controls. NOT called from renderAll: Auto-Roll redraws every tick,
// and rebuilding a <select> while it is open would close the dropdown.
// Only startup and a settings change redraw it.
function fillSelect(select, tiers, value) {
  select.replaceChildren(...tiers.map((t) => el('option', { value: t.id, textContent: t.name })));
  select.value = value;
}

function renderSettings() {
  const pauseOrder = tierById.get(settings.pauseAtTier).order;
  const below = sortedTiers.filter((t) => t.order < pauseOrder); // only tiers that are safe to trash
  $('set-autostore').checked = settings.autoStore;
  fillSelect($('set-pause'), sortedTiers, settings.pauseAtTier);
  $('set-autotrash').checked = settings.autoTrash;
  $('set-autotrash').disabled = below.length === 0;
  fillSelect($('set-trash'), below, settings.trashUpToTier);
  $('set-trash').disabled = !settings.autoTrash || below.length === 0;
}

// Every change goes through normalizeSettings, so settings are always safe.
function changeSetting(patch) {
  settings = normalizeSettings({ ...settings, ...patch }, TIERS);
  renderSettings();
  markDirty();
}

// Every panel and modal is redrawn, even closed ones, so opening a modal
// always shows current data with no extra "refresh on open" code.
function renderAll() {
  // Gear changes Luck and Roll Speed, and the biome changes Luck, so re-sync the
  // player before drawing anything.
  applyGearEffects(player, getGearEffects(gear, effectsOf));
  syncWorld(Date.now());
  renderStats();
  renderBiome();
  renderPending();
  renderHistory();
  renderEquipped();
  renderGear();
  renderInventory();
  renderCrafting();
  renderPotionCrafting();
  renderPotions();
  renderBuffs();
  renderIndex();
  renderBadges();
  renderAutoRoll();
}

// ---------- Auto-Roll loop ----------
// Every way of turning OFF goes through here, so the timer, button, message and
// manual Roll button can never disagree. It only stops the timer: it never
// touches inv, so a pending Aura is always left exactly as it is.
function stopAutoRoll(reason = '') {
  stopAutoSound(); // ends the sound session, resets the counter, cancels a playing auto tick
  clearTimeout(autoRoll.timer);
  autoRoll.timer = null;
  autoRoll.on = false;
  autoRoll.message = reason ? `Auto-Roll stopped: ${reason}` : '';
  renderAutoRoll();
}

// One roll, shared by the manual button and Auto-Roll.
function rollOnce() {
  const now = Date.now(); // captured ONCE: biome, potions and the roll all use this moment
  syncWorld(now);         // a biome that just ended is replaced BEFORE this roll
  const pool = poolForBiome(AURAS, biomeOf(biome).id); // exclusive Auras only in their biome
  const roll = performBuffedRoll(player, buffs, pool, now, potionOf);
  markDirty(); // rollCount changed, even if the Aura is then refused
  lastRoll = roll;
  recordRoll(roll);
  const received = receiveAura(inv, auraKey(roll.aura));
  // Single-use charges are spent only when the roll really succeeded.
  if (received.ok) buffs = roll.buffsAfter;
  apply(received);
}

// A chain of setTimeout, not setInterval: the next tick is scheduled only after
// this one finishes, so ticks can never overlap. The interval is recomputed
// every tick, so swapping Right Hand gear or a potion expiring takes effect on the next roll.
function autoTick() {
  autoRoll.timer = null;
  if (!autoRoll.on) return; // switched OFF while this tick was waiting
  try {
    const gate = canRollNow(inv, settings);
    if (!gate.ok) return stopAutoRoll(gate.reason);

    rollOnce();
    if (inv.pending === null) return stopAutoRoll('Roll failed'); // receiveAura refused

    const decision = decideAutoAction(tierOf(inv.pending), inv, settings, TIERS);
    if (decision.action === 'pause') {
      recordAutoRollSuccess(autoRoll.soundSession, false);
      stopAutoRoll(decision.reason); // Aura stays pending
      playReveal(lastRoll.aura, 'auto', undefined, 'stopped'); // stopped-tier audio, existing auto visual
      return;
    }

    const result = decision.action === 'trash' ? trashPending(inv) : storePending(inv);
    if (!result.ok) return stopAutoRoll(REASONS[result.reason] ?? 'Action failed');
    autoRoll.lastAction = decision.action === 'trash' ? 'Auto-trashed' : 'Auto-stored';
    apply(result); // renders the card, so lastAction must be set first
    recordAutoRollSuccess(autoRoll.soundSession);
    playReveal(lastRoll.aura, 'auto', undefined, 'none'); // audio was handled at successful receipt

    autoRoll.timer = setTimeout(autoTick, getRollInterval(effectivePlayer()));
  } catch (err) {
    console.error('Auto-Roll error:', err);
    stopAutoRoll('Unexpected error');
  }
}

function toggleAutoRoll() {
  if (autoRoll.on) return stopAutoRoll(); // manual OFF: no message, pending Aura untouched
  if (autoRoll.timer !== null) return;    // guard: never start a second chain
  const gate = canRollNow(inv, settings);
  if (!gate.ok) return stopAutoRoll(gate.reason); // stays OFF, says why
  autoRoll.soundSession = startAutoSound(); // new sound session, counter back to 0
  autoRoll.on = true;
  autoRoll.message = '';
  renderAutoRoll();
  autoRoll.timer = setTimeout(autoTick, 0); // first roll right away
}

// ---------- Save and load (Milestone 8) ----------
// What is saved lives in src/logic/saveData.js (pure) and src/save.js (localStorage). This part only
// connects them to the game: what to save, what to put back, and when to say "something changed".

// What the loader may keep. Unknown ids are dropped, so a renamed Aura, potion or biome id loses that item.
const catalog = {
  auraKeys: new Set(auraByKey.keys()),
  slotIds: SLOTS.map((s) => s.id),
  gearSlotOf: (id) => gearById.get(id)?.slot, // not slotOf: that one throws on an unknown id
  potionOf,
  maxTimedPotionDurationMs: MAX_TIMED_POTION_DURATION_MS,
  biomeIds: new Set(BIOMES.map((b) => b.id)),
  rotation: BIOME_ROTATION,
  defaultVolume: DEFAULT_VOLUME,
  normalizeSettings: (raw) => normalizeSettings(raw, TIERS),
};

let saver = null;
// Call after any change the player made. Cheap: it only starts a timer (see save.js).
// NOT called from tickWorld: expiring potions and biome changes are recalculated at load time,
// and an idle tab must never write over the tab you are playing in.
const markDirty = () => saver?.schedule();

// Everything worth saving, read at the moment of writing. Not saved: whether Auto-Roll is running,
// the roll history, the last roll card, messages, and anything calculated (luck, speed, capacity).
function snapshot() {
  return {
    rollCount: player.rollCount,
    inv, gear, potionStock, buffs, biome,
    autoRoll: settings,
    sound: { enabled: getSoundEnabled(), volume: getVolume() },
    effects: { enabled: getEffectsEnabled() },
  };
}

const SAVE_NOTICES = {
  corrupt: 'Your save could not be read, so a new game was started. The damaged save was kept as a backup in this browser.',
  repaired: 'Your save was loaded, but some values were invalid and had to be fixed or removed. The original was kept as a backup.',
  'backup-failed': 'Your save has a problem and could not be backed up, so saving is turned off this session. Nothing was changed.',
  'newer-version': 'This save comes from a newer version of the game. It was not loaded, and saving is turned off so it is not overwritten.',
  unavailable: 'This browser is blocking saving, so your progress will not be kept.',
  'other-tab': 'Another tab saved newer progress. Reload this page to continue. Saving is turned off in this tab.',
  'write-failed': 'Saving failed (browser storage may be full). It will try again after your next action.',
  'reset-failed': 'Could not reset the save.',
};

// A code with no text (like 'write-ok') hides the notice.
function showSaveNotice(code) {
  const node = $('save-notice');
  const text = SAVE_NOTICES[code];
  node.textContent = text ?? '';
  node.hidden = !text;
}

// Runs before the first render, so nothing is ever drawn from the defaults and then replaced.
function loadSavedGame() {
  saver = createSaver({ storage: getBrowserStorage(), build: snapshot, catalog, notify: showSaveNotice });
  const { state } = saver.load(); // null = no save, or one that was refused: start fresh
  settings = normalizeSettings(state?.autoRoll, TIERS);
  if (!state) return;
  player.rollCount = state.rollCount;
  inv = { ...createInventory(INVENTORY_CAPACITY), ...state.inv }; // capacity comes from config, not the save
  gear = state.gear;
  potionStock = state.potionStock;
  buffs = state.buffs;           // expired ones were already dropped by the loader
  if (state.biome) biome = state.biome; // if it ended while away, syncWorld in renderAll replaces it
  restoreSound(state.sound);
  restoreEffectsEnabled(state.effects.enabled);
}

// Two clicks to reset: the first asks, the second (within 4 seconds) does it.
let resetTimer = null;
function disarmReset() {
  clearTimeout(resetTimer);
  resetTimer = null;
  $('reset-btn').textContent = 'Reset all progress';
}
function onResetClick() {
  if (resetTimer === null) {
    $('reset-btn').textContent = 'Click again to confirm';
    resetTimer = setTimeout(disarmReset, 4000);
    return;
  }
  disarmReset();
  if (saver.reset()) location.reload(); // reset() also stops any later write, so the exit flush can't undo it
  else showSaveNotice('reset-failed');
}

function wireSaving() {
  $('set-sound').addEventListener('change', markDirty);
  $('set-volume').addEventListener('input', markDirty);
  $('set-effects').addEventListener('change', markDirty);
  // Closing, refreshing or switching away: write now if anything is waiting. A tab with no changes writes nothing.
  document.addEventListener('visibilitychange', () => { if (document.hidden) saver.flush(); });
  window.addEventListener('pagehide', () => saver.flush());
  $('reset-btn').addEventListener('click', onResetClick);
}

// Navigation works even if the content data is broken.
initModals();
initEffects();

// Startup: check the data first. If it's broken, say so and don't let the player roll.
const errors = [
  ...validateContent(AURAS, TIERS),
  ...validateCraftingData({ recipes: RECIPES, equipment: EQUIPMENT, slots: SLOTS, tiers: TIERS }),
];
if (errors.length) {
  console.error('Content problems:\n' + errors.join('\n'));
  $('data-error').hidden = false;
  $('data-error').textContent = 'Content data has errors (see console): ' + errors[0];
  $('roll-btn').disabled = true;
  $('auto-btn').disabled = true;
} else {
  loadSavedGame();
  renderSettings();
  initInventoryControls();
  renderAll();

  $('roll-btn').addEventListener('click', () => {
    if (inv.pending !== null || autoRoll.on) return;
    rollOnce();
    if (inv.pending !== null) playReveal(lastRoll.aura, 'manual'); // pending = the roll really succeeded
  });
  $('auto-btn').addEventListener('click', toggleAutoRoll);

  $('set-autostore').addEventListener('change', (e) => changeSetting({ autoStore: e.target.checked }));
  $('set-pause').addEventListener('change', (e) => changeSetting({ pauseAtTier: e.target.value }));
  $('set-autotrash').addEventListener('change', (e) => changeSetting({ autoTrash: e.target.checked }));
  $('set-trash').addEventListener('change', (e) => changeSetting({ trashUpToTier: e.target.value }));

  setInterval(tickWorld, 1000); // countdowns, expiry and biome changes; independent of the Auto-Roll chain
  wireSaving();
}