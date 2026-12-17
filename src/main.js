import { AURAS, validateAuras } from './data/auras.js';

const errors = validateAuras(AURAS);
if (errors.length) console.error('Aura data problems:\n' + errors.join('\n'));

const fmt = (n) => n.toLocaleString('en-US');

function renderIndex() {
  const list = document.getElementById('aura-list');
  const sorted = [...AURAS].sort((a, b) => a.baseRarity - b.baseRarity);
  list.innerHTML = '';
  for (const a of sorted) {
    const li = document.createElement('li');
    li.className = 'card';
    li.style.setProperty('--aura', a.visual.color);
    // textContent (not innerHTML) so data can never inject markup.
    li.append(
      Object.assign(document.createElement('h3'), { textContent: a.name }),
      Object.assign(document.createElement('div'), { className: 'tier', textContent: `${a.tier} · 1 in ${fmt(a.baseRarity)}` }),
      Object.assign(document.createElement('p'), { textContent: a.description }),
    );
    list.append(li);
  }
  document.getElementById('count').textContent = `(${AURAS.length} defined)`;
}

renderIndex();
