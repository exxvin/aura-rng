import { AURAS } from './data/auras.js';
import { TIERS } from './data/tiers.js';
import { INVENTORY_CAPACITY } from './data/config.js';
import { SLOTS, EQUIPMENT } from './data/equipment.js';
import { RECIPES } from './data/recipes.js';
import { validateContent } from './logic/validate.js';
import { createPlayer, performRoll } from './logic/roll.js';
import { getTotalLuck } from './logic/luck.js';
import { getCollection } from './logic/collection.js';
import {
  createInventory, receiveAura, storePending, trashPending,
  equipPending, equipFromInventory, trashFromInventory,
} from './logic/inventory.js';
import { createGear, equipGear, unequipGear, getGearEffects, hasGear } from './logic/equipment.js';
import { craft, getIngredientStatus, validateCraftingData } from './logic/crafting.js';
import { applyGearEffects } from './logic/playerStats.js';
import { initModals, openModal } from './ui/modals.js';

// UI tuning (presentation only, no game rules).
const HISTORY_SIZE = 6;  // how many recent rolls the strip shows
const GLOW_MAX_LOG = 6;  // an Aura at 1 in 1,000,000 or rarer gets the full glow

const $ = (id) => document.getElementById(id);
const fmt = (n) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
const tierById = new Map(TIERS.map((t) => [t.id, t]));

// One place that decides how an Aura is identified in the inventory.
const auraKey = (a) => a.id ?? a.name;
const auraByKey = new Map(AURAS.map((a) => [auraKey(a), a]));

// Gear lookups (data -> small helper functions the logic files ask for).
const gearById = new Map(EQUIPMENT.map((e) => [e.id, e]));
const slotOf = (id) => gearById.get(id).slot;
const effectsOf = (id) => gearById.get(id).effects;
const tierOf = (key) => auraByKey.get(key).tier;

const EFFECT_LABELS = { luck: 'Luck', bonusBoost: 'Bonus' };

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
};

const player = createPlayer();
let inv = createInventory(INVENTORY_CAPACITY);
let gear = createGear(SLOTS.map((s) => s.id));
let lastRoll = null;
let shownRoll = 0;     // roll number whose card was last drawn, so only a NEW roll animates
let rollHistory = [];  // UI-only: newest first, never saved, not part of inv or player

// Builds an element; textContent (not innerHTML) so data can never inject markup.
function el(tag, props = {}) {
  return Object.assign(document.createElement(tag), props);
}

const tierLine = (a) => `${tierById.get(a.tier).name} · 1 in ${fmt(a.baseRarity)}`;
const slotName = (slotId) => SLOTS.find((s) => s.id === slotId)?.name ?? slotId;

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

// Runs any logic action. Results may carry `inventory`, `gear`, or both.
// On failure nothing changes; show why.
function apply(result) {
  if (!result.ok) {
    showMessage(REASONS[result.reason] ?? 'Action failed.');
    return;
  }
  if (result.inventory) inv = result.inventory;
  if (result.gear) gear = result.gear;
  showMessage('');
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

// Collection index: undiscovered Auras stay hidden as "???" until you roll them.
function renderIndex() {
  const { entries, found, total } = getCollection(AURAS, inv.discovered, auraKey);
  $('count').textContent = `(${found}/${total} discovered)`;
  $('aura-list').replaceChildren(
    ...entries.map(({ aura, discovered, timesRolled }) => {
      const li = el('li', { className: discovered ? 'card' : 'card locked' });
      if (discovered) {
        li.style.setProperty('--aura', aura.visual.color);
        li.append(
          el('h3', { textContent: aura.name }),
          el('div', { className: 'tier', textContent: tierLine(aura) }),
          el('p', { textContent: aura.description }),
          el('p', { className: 'muted', textContent: `Rolled ×${fmt(timesRolled)}` }),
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
  $('roll-count').textContent = fmt(player.rollCount);
  $('luck').textContent = `x${fmt(getTotalLuck(player, player.rollCount + 1))}`;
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
  if (inv.pending === null) {
    box.replaceChildren(el('div', { className: 'result-empty', textContent: 'Roll to get an Aura.' }));
    return;
  }
  const aura = auraByKey.get(inv.pending);
  const luckText = lastRoll
    ? `Rolled with Luck x${fmt(lastRoll.luck)}${lastRoll.bonus ? ` (${lastRoll.bonus.name})` : ''}`
    : '';

  // Fade in only for a brand-new roll, not when a modal action redraws the page.
  const isNew = lastRoll !== null && lastRoll.rollNumber !== shownRoll;
  if (lastRoll) shownRoll = lastRoll.rollNumber;

  const card = el('div', { className: `result aura-accent${isNew ? ' is-new' : ''}` });
  setAuraStyle(card, aura);
  card.append(
    el('h3', { textContent: aura.name }),
    el('div', { className: 'tier', textContent: tierLine(aura) }),
    el('p', { className: 'muted', textContent: luckText }),
    actions(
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
  const list = $('inv-list');
  $('inv-count').textContent = `(${inv.items.length}/${inv.capacity})`;
  if (inv.items.length === 0) {
    list.replaceChildren(el('li', { className: 'muted', textContent: 'Empty.' }));
    return;
  }
  list.replaceChildren(
    ...inv.items.map((key, i) => {
      const aura = auraByKey.get(key);
      const li = el('li', { className: 'slot aura-accent' });
      setAuraStyle(li, aura);
      li.append(
        el('h3', { textContent: aura.name }),
        el('div', { className: 'tier', textContent: tierLine(aura) }),
        actions(
          button('Equip', () => apply(equipFromInventory(inv, i))),
          button('Trash', () => apply(trashFromInventory(inv, i)), 'btn-danger'),
        ),
      );
      return li;
    }),
  );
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
      const needs = status
        .map((s) => `${tierById.get(s.tier).name} ${s.have}/${s.need}`)
        .join(' · ');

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
        el('p', { className: 'muted', textContent: `Needs: ${needs}` }),
        actions(craftBtn),
      );
      return li;
    }),
  );
}

// Every panel and modal is redrawn, even closed ones, so opening a modal
// always shows current data with no extra "refresh on open" code.
function renderAll() {
  // Gear changes Luck, so re-sync the player before drawing anything.
  applyGearEffects(player, getGearEffects(gear, effectsOf));
  renderStats();
  renderPending();
  renderHistory();
  renderEquipped();
  renderGear();
  renderInventory();
  renderCrafting();
  renderIndex();
  renderBadges();
  // You must decide on a rolled Aura before rolling again.
  $('roll-btn').disabled = inv.pending !== null;
}

// Navigation works even if the content data is broken.
initModals();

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
} else {
  renderAll();
  $('roll-btn').addEventListener('click', () => {
    if (inv.pending !== null) return;
    lastRoll = performRoll(player, AURAS);
    recordRoll(lastRoll);
    apply(receiveAura(inv, auraKey(lastRoll.aura)));
  });
}