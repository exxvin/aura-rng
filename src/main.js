import { AURAS } from './data/auras.js';
import { TIERS } from './data/tiers.js';
import { validateContent } from './logic/validate.js';
import { createPlayer, performRoll } from './logic/roll.js';
import { getTotalLuck } from './logic/luck.js';

const $ = (id) => document.getElementById(id);
const fmt = (n) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
const tierById = new Map(TIERS.map((t) => [t.id, t]));
const player = createPlayer();

// Builds an element; textContent (not innerHTML) so data can never inject markup.
function el(tag, props = {}) {
  return Object.assign(document.createElement(tag), props);
}

function renderIndex() {
  const list = $('aura-list');
  const sorted = [...AURAS].sort((a, b) => a.baseRarity - b.baseRarity);
  list.innerHTML = '';
  for (const a of sorted) {
    const li = el('li', { className: 'card' });
    li.style.setProperty('--aura', a.visual.color);
    li.append(
      el('h3', { textContent: a.name }),
      el('div', { className: 'tier', textContent: `${tierById.get(a.tier).name} · 1 in ${fmt(a.baseRarity)}` }),
      el('p', { textContent: a.description }),
    );
    list.append(li);
  }
  $('count').textContent = `(${AURAS.length} defined)`;
}

function renderStats() {
  $('roll-count').textContent = fmt(player.rollCount);
  $('luck').textContent = `x${fmt(getTotalLuck(player, player.rollCount + 1))}`;
}

function renderResult({ aura, luck, bonus }) {
  const tier = tierById.get(aura.tier);
  const box = $('result');
  box.style.setProperty('--aura', aura.visual.color);
  box.className = 'result';
  box.replaceChildren(
    el('h3', { textContent: aura.name }),
    el('div', { className: 'tier', textContent: `${tier.name} · 1 in ${fmt(aura.baseRarity)}` }),
    el('p', { className: 'muted', textContent: `Rolled with Luck x${fmt(luck)}${bonus ? ` (${bonus.name})` : ''}` }),
    );
}

// Startup: check the data first. If it's broken, say so and don't let the player roll.
const errors = validateContent(AURAS, TIERS);
if (errors.length) {
  console.error('Content problems:\n' + errors.join('\n'));
  $('data-error').hidden = false;
  $('data-error').textContent = 'Content data has errors (see console): ' + errors[0];
  $('roll-btn').disabled = true;
} else {
  renderIndex();
  renderStats();
  $('roll-btn').addEventListener('click', () => {
    renderResult(performRoll(player, AURAS));
    renderStats();
  });
}