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
const effectText = (effects) =>
  Object.entries(effects).map(([k, v]) => `${EFFECT_LABELS[k] ?? k} x${fmt(v)}`).join(', ');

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

// Builds an element; textContent (not innerHTML) so data can never inject markup.
function el(tag, props = {}) {
  return Object.assign(document.createElement(tag), props);
}

const tierLine = (a) => `${tierById.get(a.tier).name} · 1 in ${fmt(a.baseRarity)}`;

function button(label, onClick) {
  const b = el('button', { type: 'button', textContent: label });
  b.addEventListener('click', onClick);
  return b;
}

function actions(...buttons) {
  const div = el('div', { className: 'actions' });
  div.append(...buttons);
  return div;
}

// Runs any logic action. Results may carry `inventory`, `gear`, or both.
// On failure nothing changes; show why.
function apply(result) {
  if (!result.ok) {
    $('message').textContent = REASONS[result.reason] ?? 'Action failed.';
    return;
  }
  if (result.inventory) inv = result.inventory;
  if (result.gear) gear = result.gear;
  $('message').textContent = '';
  renderAll();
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

function renderPending() {
  const box = $('result');
  if (inv.pending === null) {
    box.className = '';
    box.replaceChildren(el('p', { className: 'muted', textContent: 'Roll to get an Aura.' }));
    return;
  }
  const aura = auraByKey.get(inv.pending);
  const luckText = lastRoll
    ? `Rolled with Luck x${fmt(lastRoll.luck)}${lastRoll.bonus ? ` (${lastRoll.bonus.name})` : ''}`
    : '';
  box.className = 'result';
  box.style.setProperty('--aura', aura.visual.color);
  box.replaceChildren(
    el('h3', { textContent: aura.name }),
    el('div', { className: 'tier', textContent: tierLine(aura) }),
    el('p', { className: 'muted', textContent: luckText }),
    actions(
      button('Equip', () => apply(equipPending(inv))),
      button('Store', () => apply(storePending(inv))),
      button('Trash', () => apply(trashPending(inv))),
    ),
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
  box.className = 'slot';
  box.style.setProperty('--aura', aura.visual.color);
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
      const li = el('li', { className: 'slot' });
      li.style.setProperty('--aura', aura.visual.color);
      li.append(
        el('h3', { textContent: aura.name }),
        el('div', { className: 'tier', textContent: tierLine(aura) }),
        actions(
          button('Equip', () => apply(equipFromInventory(inv, i))),
          button('Trash', () => apply(trashFromInventory(inv, i))),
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
      const li = el('li', { className: 'slot' });
      li.append(el('h3', { textContent: slot.name }));
      if (id === null) {
        li.append(el('p', { className: 'muted', textContent: 'Empty.' }));
      } else {
        const item = gearById.get(id);
        li.append(
          el('div', { className: 'tier', textContent: `${item.name} · ${effectText(item.effects)}` }),
          actions(button('Unequip', () => apply(unequipGear(gear, slot.id)))),
        );
      }
      return li;
    }),
  );

  const bag = $('gear-bag');
  if (gear.owned.length === 0) {
    bag.replaceChildren(el('li', { className: 'muted', textContent: 'No spare gear. Craft some below.' }));
    return;
  }
  bag.replaceChildren(
    ...gear.owned.map((id) => {
      const item = gearById.get(id);
      const li = el('li', { className: 'slot' });
      li.append(
        el('h3', { textContent: item.name }),
        el('div', { className: 'tier', textContent: `${item.slot ? slotName(item.slot) : ''} · ${effectText(item.effects)}` }),
        el('p', { className: 'muted', textContent: item.description }),
        actions(button('Equip', () => apply(equipGear(gear, id, slotOf)))),
      );
      return li;
    }),
  );
}

const slotName = (slotId) => SLOTS.find((s) => s.id === slotId)?.name ?? slotId;

function renderCrafting() {
  $('recipe-list').replaceChildren(
    ...RECIPES.map((recipe) => {
      const item = gearById.get(recipe.result);
      const status = getIngredientStatus(inv, recipe, tierOf);
      const owned = hasGear(gear, recipe.result);
      const canCraft = !owned && status.every((s) => s.have >= s.need);
      const needs = status
        .map((s) => `${tierById.get(s.tier).name} ${s.have}/${s.need}`)
        .join(' · ');

      const craftBtn = button(owned ? 'Owned' : 'Craft', () => apply(craft(inv, gear, recipe, tierOf)));
      craftBtn.disabled = !canCraft;

      const li = el('li', { className: 'slot' });
      li.append(
        el('h3', { textContent: item.name }),
        el('div', { className: 'tier', textContent: `${slotName(item.slot)} · ${effectText(item.effects)}` }),
        el('p', { className: 'muted', textContent: `Needs: ${needs}` }),
        actions(craftBtn),
      );
      return li;
    }),
  );
}

function renderAll() {
  // Gear changes Luck, so re-sync the player before drawing anything.
  applyGearEffects(player, getGearEffects(gear, effectsOf));
  renderStats();
  renderPending();
  renderEquipped();
  renderGear();
  renderInventory();
  renderCrafting();
  renderIndex();
  // You must decide on a rolled Aura before rolling again.
  $('roll-btn').disabled = inv.pending !== null;
}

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
    apply(receiveAura(inv, auraKey(lastRoll.aura)));
  });
}