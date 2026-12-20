# Aura RNG — Project Context

## 1. Project Overview

Aura RNG is a personal, single-player incremental RNG/collection game inspired by Sol's RNG.

The player repeatedly rolls for random Auras, collects and discovers them, manages inventory, crafts equipment, and improves their Luck and Roll Speed.

The project is primarily a learning experience. Code should remain modular, readable, beginner-friendly, and easy to expand.

### Core Gameplay Loop

1. Roll for a random Aura.
2. Decide whether to store, equip, or discard it.
3. Collect duplicates and lower-tier Auras.
4. Use stored Auras for crafting.
5. Craft and equip equipment to improve player stats.
6. Discover increasingly rare Auras and explore different biomes.

---

## 2. Technology Stack

- HTML
- CSS
- Vanilla JavaScript
- JavaScript ES Modules
- Browser localStorage (save system, M8)
- Python HTTP server for local development
- Node.js built-in test runner

### Development Constraints

- No frontend frameworks.
- No TypeScript unless explicitly discussed and approved.
- No backend, authentication, multiplayer, or cloud database.
- No unnecessary dependencies.
- GitHub is used for source control.
- Local project files are the source of truth.

---

## 3. Architecture Principles

Keep the project modular and data-driven.

Separate responsibilities:

- `data/`: Configuration and game content.
- `logic/`: Game mechanics and calculations.
- `ui/`: Rendering, interactions, visual effects, and audio.
- `main.js`: Application initialization and coordination.
- `save.js` and `logic/saveData.js`: persistence (M8).

### Important Rules

1. Avoid hardcoding Aura names or rarity categories into game logic.
2. Adding new content should primarily require editing data files.
3. Keep game logic independent from DOM manipulation where practical.
4. Use pure functions for calculations and testable logic.
5. Avoid unnecessary architectural rewrites.
6. Preserve existing working features when implementing new milestones.

---

## 4. Main Game Systems

### RNG System
- Auras have configurable base rarity (1 in N).
- Luck modifies effective roll odds.
- Bonus rolls and other roll modifiers are supported.
- Biomes can modify Luck and available Aura pools.

### Inventory and Collection
- Players store obtained Auras.
- Collection tracks discovered Auras.
- Duplicate Auras can be used as crafting materials.
- Inventory capacity is managed by the inventory system.

### Equipment and Crafting
- Left-hand equipment improves Luck.
- Right-hand equipment improves Roll Speed or other supported roll bonuses.
- Recipes are data-driven.
- Equipment affects calculated player stats.

### Consumables and Buffs
- Timed Luck and Roll Speed boosts.
- Single-use roll boosts.
- Buffs have expiration or consumption conditions.
- Different buffs can multiply together according to existing rules.

### Biomes and Weather
Current biome types:
- Normal
- Windy
- Rainy
- Starfall
- Corruption

Biome selection is randomized using weighted probabilities.

Biome effects can modify Luck and restrict Aura availability.

Exclusive Auras are hidden in the collection until discovered.

### Auto-Roll
- Uses the existing roll pipeline.
- Supports automatic storage and trash decisions.
- Can stop at a configured rarity threshold.
- Stops when inventory or other configured conditions require it.
- Uses a single ON/OFF control.
- Prevents overlapping roll execution.
- Provides audio feedback while running.

### Visual Effects
- Tier-based Aura reveals.
- Rarity glow and reveal animations.
- Cinematic reveals for higher rarities.
- Particle bursts.
- Biome-specific weather.
- Effects toggle.
- Reduced-motion support.

### Audio
- Synthesized sounds using the Web Audio API.
- Tier-specific reveal sounds.
- Manual-roll feedback.
- Quiet Auto-Roll tick after every successfully processed roll.
- Final Aura reveal takes priority over the regular Auto-Roll tick.
- Sound toggle and master volume control.
- Audio failures must not interrupt gameplay.

### Persistence
- Progress saves automatically to localStorage: after changes (1 second throttle) and when the tab is hidden or closed.
- Saved: roll count, inventory and discovered Auras, gear, potion stock, active buffs, biome, Auto-Roll settings, Sound on and volume, Effects on.
- Not saved: whether Auto-Roll is running, roll history, calculated stats.
- Timers are absolute timestamps, so potions and biomes keep counting while the game is closed.
- Corrupt or repaired saves are backed up before being replaced. Saves from a newer game version are never loaded or overwritten.
- Never rename an Aura, potion, biome or gear id (old saves would lose that item). Add a new id instead.
- Adding a saved field: update `buildSave` and `parseSave`. Raise `SAVE_VERSION` and add a migration only when changing a field's meaning or removing one.

---

## 5. Project Structure

The following is the expected architectural structure. Claude must verify actual filenames and folders before modifying anything.

```text
aura-rng/
├── index.html
├── style.css
├── package.json
├── PROJECT_CONTEXT.md
├── PROGRESS.md
├── src/
│   ├── main.js
│   ├── save.js                  # localStorage layer (M8)
│   ├── data/
│   │   ├── auras.js
│   │   ├── tiers.js
│   │   ├── recipes.js
│   │   ├── potions.js
│   │   ├── biomes.js
│   │   ├── effects.js
│   │   └── sounds.js
│   ├── logic/
│   │   ├── rng.js
│   │   ├── inventory.js
│   │   ├── collection.js
│   │   ├── crafting.js
│   │   ├── equipment.js
│   │   ├── buffs.js
│   │   ├── biomes.js
│   │   ├── autoRoll.js
│   │   ├── playerStats.js
│   │   └── saveData.js           # pure save format and validation (M8)
│   └── ui/
│       ├── effects.js
│       ├── particles.js
│       └── audio.js
└── tests/
```

Some filenames may differ in the actual project. Do not create duplicate modules simply to match this document.

---

## 6. Development Workflow

Claude should act as:
- Game developer
- Systems designer
- Software architect
- Programming mentor

### Workflow Rules

1. Work one milestone at a time.
2. Inspect existing code before proposing modifications.
3. Present a design and explain decisions before implementation.
4. Wait for explicit approval before coding.
5. Explain important JavaScript concepts in beginner-friendly language.
6. Modify only necessary files.
7. Provide complete replacement files when practical.
8. Do not resend unchanged files.
9. Provide exact paths for all changes.
10. Include test instructions and suggested Git commit messages.

Never assume changes were applied or tests passed without confirmation.

---

## 7. Current Development Stage

M1 through M8 are completed. All planned milestones are done.

Any further work is optional. Design it first and wait for approval, as before.

---

## 8. Important Design Philosophy

Aura RNG should remain a manageable personal project.

Prioritize:
- Reliable mechanics
- Consistent state management
- Readable code
- Modular architecture
- Good user experience
- Testable systems
- Incremental development

Avoid unnecessary complexity and feature creep.