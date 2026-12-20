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
| M8 | Save System and Persistence | Next |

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

---

# M8 — Save System and Persistence

**Status: Not started — Design pending approval**

## Goal

Persist game progress using browser localStorage.

Players should be able to close and reopen the game without losing progress.

### Potential Save Data

Claude must inspect the actual implementation and determine the correct state fields.

Potential data includes:
- Inventory.
- Discovered Auras.
- Equipped Aura.
- Equipped gear.
- Player statistics.
- Roll count.
- Potion stock.
- Active buffs and expiration timestamps.
- Current biome and expiration timestamp.
- Auto-Roll settings.
- Sound settings.
- Volume setting.
- Effects setting.

### Proposed Architecture

Potential new files:

```text
src/
├── save.js
└── logic/
    └── saveData.js
```

`saveData.js`:
- Build serializable save data.
- Parse and validate saved data.
- Handle version migrations.
- Provide testable pure functions.

`save.js`:
- Interact with localStorage.
- Load saved progress.
- Save current progress.
- Schedule debounced saves.
- Handle reset and storage errors.

`main.js`:
- Load state during initialization.
- Schedule saves after important state changes.

These are proposals, not approved implementation decisions.

### Planned Tests

- Save/load round trip.
- Missing optional fields.
- Invalid field types.
- Unknown Aura IDs.
- Corrupted JSON.
- Expired buffs and biome timers.
- Save version migration.
- Future-version save protection.
- Debounced saving.
- Multiple-tab behavior.
- Browser refresh and reopening.

### Decisions Pending

1. Whether buffs and biome durations continue counting while the game is closed.
2. Whether corrupted saves should be backed up before starting fresh.
3. Whether saves from newer game versions should be protected from being overwritten.

No M8 code should be written until the user approves the design.

---

# Current Next Action

**Complete M7 documentation and inspect the actual codebase before finalizing M8 architecture.**

Claude must verify:
- Actual filenames and module responsibilities.
- Actual player state structure.
- Existing settings state.
- Active buff and biome timestamp formats.
- All important state mutation points.

Do not assume this document perfectly matches the current code.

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