# Aura RNG — Development Progress

## Overall Status

| Milestone | Description | Status |
|---|---|---|
| M1 | Project Foundation | Complete |
| M2 | Core RNG System | Complete |
| M3 | Inventory and Collection | Complete |
| M4 | Crafting and Equipment | Complete |
| M4.5 | UI Layout and Navigation Refactor | Complete |
| M5 | Auto-Roll and Quality of Life | Completed implementation; verify final status |
| M6a | Consumables and Buffs | Completed implementation; verify final status |
| M6b | Biomes and Weather Logic | Completed implementation; verify final status |
| M7a | Visual Polish and Aura Reveals | Complete |
| M7b | Particle Effects and Biome Weather | Complete |
| M7c | Sound Effects | Complete |
| M8 | Save System and Persistence | Complete |

---

## M1 — Project Foundation

**Status: Complete**

Established the initial project structure and development environment.

Technology:
- HTML
- CSS
- Vanilla JavaScript
- ES Modules
- Local Python HTTP server

---

## M2 — Core RNG System

**Status: Complete**

Implemented the core Aura rolling mechanics.

Features:
- Random Aura generation.
- Configurable Aura rarity.
- Luck calculations.
- Roll processing.
- Data-driven Aura definitions.

---

## M3 — Inventory and Collection

**Status: Complete**

Implemented:
- Aura inventory.
- Inventory capacity.
- Aura storage and management.
- Collection discovery tracking.
- Aura Index.

---

## M4 — Crafting and Equipment

**Status: Complete**

Implemented:
- Crafting recipes.
- Equipment slots.
- Equipment bonuses.
- Player stat calculations.
- Crafting using stored Auras.

---

## M4.5 — UI Layout and Navigation Refactor

**Status: Complete**

Refactored the original vertically stacked interface into a dashboard layout.

Features:
- Left navigation.
- Central rolling area.
- Right player status panel.
- Secondary feature panels.
- Responsive layout.
- Improved equipment and Aura presentation.

**Last reported testing:** 57/57 tests passed.

---

## M5 — Auto-Roll and Quality of Life

**Status: Implemented; final verification needed**

Features discussed and implemented:
- Auto-Roll ON/OFF toggle.
- Automatic Aura storage and trash decisions.
- Configurable stop rarity.
- Inventory-full handling.
- Timer-based roll scheduling.
- Automatic stop messages.
- Prevention of overlapping rolls.
- Pending Aura handling.

Claude should inspect the current implementation before making changes.

---

## M6a — Consumables and Buffs

**Status: Implemented; final verification needed**

Features:
- Timed Luck boosts.
- Timed Roll Speed boosts.
- Single-use roll boosts.
- Potion crafting.
- Buff expiration.
- Multiple compatible buff multipliers.

---

## M6b — Biomes

**Status: Implemented; final verification needed**

Biomes:
- Normal
- Windy
- Rainy
- Starfall
- Corruption

Features:
- Weighted random biome rotation.
- Biome-specific Luck multipliers.
- Biome-exclusive Auras.
- Timed biome duration.
- Hidden exclusive Aura identities until discovery.

---

## M7a — Visual Polish

**Status: Complete**

Features:
- Tier-specific Aura reveal animations.
- Rarity-based glow.
- Cinematic reveals.
- Effects toggle.
- Reduced-motion support.
- Improved Common and Uncommon animations.

---

## M7b — Particle Effects and Weather

**Status: Complete**

Features:
- Particle bursts on Aura reveals.
- Biome-specific ambient weather.
- Rainy rain streaks.
- Starfall particles.
- Corruption haze and particles.
- Windy horizontal streaks.
- Performance limits.
- Hidden-tab handling.
- Effects toggle integration.

Weather visibility was refined by adjusting canvas layering and particle presentation.

---

## M7c — Sound Effects

**Status: Complete**

Features:
- Web Audio API synthesized sounds.
- Tier-specific reveal sounds.
- Manual-roll feedback.
- Auto-Roll feedback after every successfully processed roll.
- Quiet Auto-Roll tick.
- Tier-specific reveal sound takes priority when Auto-Roll stops on a target Aura.
- Sound toggle.
- Master volume slider.
- Audio cleanup and priority handling.

### Auto-Roll Audio Fix

A previous implementation had two issues:
- Continuing Auto-Roll calls did not pass the correct session ID.
- The stopping Aura reveal used an invalidated session and incorrect audio mode.

These were fixed.

A subsequent adjustment changed the Auto-Roll tick frequency from every three successful rolls to every successful processed roll.

The success recording was moved after successful storage/trash processing.

### Testing

M7c was manually tested by the user and confirmed working.

### M7 files (M7a to M7c)

Added: src/ui/effects.js, src/ui/particles.js, src/ui/audio.js, src/data/effects.js,
src/data/sounds.js, and the tests for effects, particles and audio.
Modified: src/main.js, index.html (#fx-weather and #fx-burst canvases, #reveal-fx overlay,
Display and Sound settings), style.css (M7a and M7b blocks).

### M7 known limitations

- DOM, canvas and Web Audio code is checked by eye and ear in one browser only. Only the pure logic has unit tests.
- Browsers throttle timers in hidden tabs, so Auto-Roll runs slower there.
- playReveal takes a separate visual mode and sound mode during Auto-Roll. This works but is a bit awkward.
- Adding a tier needs one row each in REVEALS and SOUNDS, plus a `burst` for Rare and above.

---

# M8 — Save System and Persistence

**Status: Complete.** Delivered in three steps. Manual browser checks 1 to 13 passed. `npm test`: 220 passing.

Progress now saves to browser localStorage and loads at startup.

### Files

Added: src/logic/saveData.js, src/save.js, tests/saveData.test.js (26 tests), tests/save.test.js (24 tests).
Modified: src/main.js, src/ui/audio.js, src/ui/effects.js, index.html, style.css.

### How it is built

- `saveData.js` (pure, no DOM or storage): `buildSave`, `parseSave(raw, catalog, now)`, `MIGRATIONS`. Validates and repairs every section. The catalog (known ids and rules) is passed in from main.js.
- `save.js`: `createSaver({ storage, build, catalog, ... })` gives `load`, `schedule`, `flush`, `reset`, `isLocked`. Storage, clock and timer are parameters, so tests use fakes.
- `main.js`: the catalog, `snapshot()`, `markDirty()` hooks, notices, and the two-click reset.

### What is saved

rollCount, inventory (items, equipped, pending, discovered), gear, potion stock, active buffs, biome,
Auto-Roll settings, Sound on and volume, Effects on.
Format: `{ version: 1, revision, savedAt, data }` under the key `aura-rng-save`.

Not saved: whether Auto-Roll is running, the roll history, the last roll card, messages,
calculated stats (luck, speed), inventory capacity (comes from config).

### Rules

- Timers are absolute timestamps and keep counting while the tab is hidden or closed. Expired buffs are dropped at load. An ended biome is replaced by `syncBiome`.
- Saving is a 1 second throttle (`SAVE_DELAY_MS` in save.js) with a dirty flag. The write reads the latest state. An idle tab never writes. Also flushed when the tab is hidden and on pagehide.
- Potion expiry and biome rotation do not mark the save dirty (they are recalculated at load).
- Every write checks the stored revision. If another tab wrote or reset, or a newer game wrote, this tab stops saving and shows a notice.
- A corrupt or repaired save is backed up first (`aura-rng-save-corrupt`, the one before it in `-prev`). If the backup fails, saving is off for the session.
- A save from a newer game version is never loaded or overwritten.
- Reset is a two-click button. It removes the save, keeps the backups, blocks later writes and reloads.

### Changing saved data later

- Adding a field: add it to `buildSave` and `parseSave` with a default. No version bump needed.
- Changing a field's meaning or removing one: raise `SAVE_VERSION` and add `MIGRATIONS[n]`.
- Never rename an Aura, potion, biome or gear id in the data files. Old saves drop unknown ids (a backup is kept). Add a new id instead.

### Known limitations

- The main.js wiring has no automated test. It is covered by the manual checklist.
- The Recent rolls strip is empty after a refresh (UI only, never saved).
- No export or import file, no live cross-tab warning (the older tab finds out when it next saves), no tamper protection.
- Reset also deletes a newer-version save if confirmed twice.
- Notices stay until reload, except after a failed write recovers.
- A save repaired at load is rewritten with the next change, not immediately.

---

# Current Next Action

All planned milestones (M1 to M8) are complete. Anything further is optional and needs a design discussion first.

Before each commit: run `npm test` and `git diff src/data` (leftover test edits in data files break tests).

---

# Development Rules

- One milestone at a time.
- No implementation before approval.
- Inspect before modifying.
- Avoid unrelated changes.
- Run relevant tests after changes.
- Run the full test suite when appropriate.
- Report exact modified files.
- Explain results and manual browser testing steps.
- Never claim tests passed without running them.