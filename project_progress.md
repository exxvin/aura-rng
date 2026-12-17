# Aura RNG Game — Progress Tracker

**Type:** Local single-player gacha/RNG learning project  
**Goal:** Small, readable codebase built one milestone at a time (rolling, inventory, crafting, potions, biomes, reveal animations, and saves).

---

## Quick Start
1. Unzip `aura-rng-m1.zip`
2. Run a local server in the project folder:
   ```bash
   python3 -m http.server 8000
   ```
3. Open `http://localhost:8000` in your browser.
   - *Expected for M1:* 9 Aura cards sorted by rarity and a disabled **Roll** button.

> **Note:** Opening `index.html` directly by double-clicking will fail due to ES module security rules. Always use the local server command above.

---

## Milestones

- [x] **Milestone 1: Foundation** *(~5 min setup)*
  - [x] `index.html` and `style.css` starter layout
  - [x] `src/data/auras.js` with 9 Aura entries
  - [x] Aura table validated in Node (no errors)
  - [ ] Verify page visually in a browser
- [ ] **Milestone 2: RNG** *(~30–45 min)*
  - [ ] Implement `src/logic/rng.js` and luck formula
  - [ ] Enable Roll button
  - [ ] Add initial unit tests for RNG logic
- [ ] **Milestone 3: Inventory**
  - [ ] Implement `src/logic/inventory.js`
  - [ ] *(Decision point: consider upgrading to TypeScript + Vite after M3)*
- [ ] **Milestone 4: Crafting** *(depends on Inventory)*
  - [ ] Add `src/data/recipes.js` and `src/logic/crafting.js`
- [ ] **Milestone 5: Auto-roll**
- [ ] **Milestone 6: Potions & Biomes** *(depends on RNG luck formula)*
  - [ ] Add `src/data/potions.js`, `src/data/biomes.js`, and `src/logic/buffs.js`
- [ ] **Milestone 7: Polish**
  - [ ] Reveal animations & accessibility audit
- [ ] **Milestone 8: Saves**
  - [ ] Implement `src/save.js` using `localStorage` (single JSON blob)
  - [ ] *(Keep state design save-friendly early to avoid a rewrite here)*

---

## Tech Stack & Decisions

- **Current Choice:** Vanilla JavaScript with ES modules (`import`/`export`)
  - *Why:* Zero install, no build step, concepts are visible directly. Only requires a browser and Python.
- **Future Alternative:** TypeScript + Vite (type-checked data schemas; adds Node tooling). Good upgrade path after Milestone 3.
- **Ruled Out:** Godot / Phaser (hides core logic behind an engine; poor fit for learning RNG and systems first).
- **Persistence:** `localStorage` (single JSON blob, no database needed).

---

## Folder Structure & Rules

```text
index.html, style.css
src/
├── data/     auras.js (done), recipes.js, potions.js, biomes.js   # pure data
├── logic/    rng.js, inventory.js, crafting.js, buffs.js          # no DOM, easy to test
├── ui/       render functions                                      # later
└── save.js                                                         # localStorage
```

**Core Rule:** `logic/` never touches the page (DOM), and `data/` never contains code (except the validator). This separation keeps the RNG easily testable.

---

## Key Concepts Used
- **ES Modules (`import`/`export`):** Splits code across files cleanly (requires a local server).
- **Data-Driven Design:** Adding a new Aura is just one new object in `auras.js` with no other files touched.
- **Safe Rendering (`textContent`):** Used instead of `innerHTML` to prevent data from injecting HTML.

---

## Known Gaps, Risks & Deferred Items
- **Browser check:** M1 page has not been opened/verified in a browser yet.
- **Testing:** No automated tests yet (will start in M2 when logic is added).
- **Accessibility:** Basic rules followed (focus ring, 44px button, contrast), but not yet audited.
- **Risk:** Double-clicking `index.html` fails due to ES module restrictions.

---

## Open Questions
- [ ] Programming experience level: *(fill in)*
- [ ] Stack preference going forward: Stay on **plain JavaScript** or switch to **TypeScript**?