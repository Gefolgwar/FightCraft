# Modular Monolith Refactoring — Design Spec

**Date:** 2026-05-21
**Status:** Approved
**Branch:** dev

## Goal

Refactor FightCraft from a tangled monolith (3,579 nodes, 5,213 edges, 307 communities with 0.04 cohesion) into a modular monolith with:

- **Module = folder** with a single public API (`index.js`)
- **Max 500 lines per file** (currently 19 files exceed this; pure data files like `world-cities.js` exempt)
- **Zero circular dependencies**
- **Zero `window.*` globals** (currently 80+)
- **Clean graphify graph** with minimal cross-module edges
- **Zero functionality loss** — everything works as before

## Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Module boundaries | Domain-based (9 modules) | Cleanest graph, smallest coupling |
| Firebase access | Separate `firebase/` module | Single source of truth for data access |
| Inter-module communication | Event bus + `addEventListener` | Replaces 80+ `window.*` globals, breaks god nodes |
| HTML templates | Co-located with domain logic | Module = folder = logic + templates |
| Migration strategy | Incremental (module by module) | Each step works, can stop anytime |

## Module Structure

```
www/
├── index.html               ← Redirect → core/index.html
├── css/style.css
├── assets/
│
├── core/                    ← Application foundation
│   ├── index.js             ← Public API re-exports
│   ├── app.js               ← Slim init sequence (~200 lines)
│   ├── event-bus.js          ← Central event bus
│   ├── game-loops.js         ← Regen, income, world sync loops
│   ├── ui-loader.js          ← HTML template injection at startup
│   ├── logger.js             ← Console interceptor
│   ├── diagnostics.js        ← Runtime diagnostics
│   ├── geometry-utils.js     ← Spatial helpers
│   ├── capacitor.js          ← Capacitor stub
│   └── index.html            ← True entry point (thin shell)
│
├── auth/                    ← Authentication & character management
│   ├── index.js
│   ├── login.js              ← Firebase auth flow
│   ├── character-selection.js
│   ├── login.html
│   └── character-selection.html
│
├── player/                  ← Player state & progression
│   ├── index.js
│   ├── game-state.js         ← State singleton (~200 lines)
│   ├── stats.js              ← recalculateStats(), stat allocation
│   ├── inventory.js          ← Add/remove items, equipment
│   ├── save-load.js          ← Firestore save/load, BigInt XP
│   └── player-panel.html
│
├── combat/                  ← Battle system
│   ├── index.js
│   ├── combat-engine.js      ← Core combat loop, zone resolution
│   ├── battle-logic.js       ← Pure damage/hit/crit math
│   ├── pvp.js                ← PvP requests, RTDB sync, leaderboard
│   ├── groups.js             ← Group/party system
│   ├── arena.js              ← Arena boundary, creation/cleanup
│   ├── combat.html           ← Combat screen templates
│   └── encounter.html        ← Pre-combat dialog
│
├── map/                     ← Geography & rendering
│   ├── index.js
│   ├── map-init.js           ← Leaflet init, base layer
│   ├── markers.js            ← Player/monster/POI markers
│   ├── fog.js                ← Fog of war
│   ├── territory.js          ← H3 territory, canvas rendering
│   ├── territory-canvas.js   ← Canvas territory layer (from territory-canvas.js)
│   ├── territory-service.js  ← Territory management (from territory-service.js)
│   ├── kingdom.js            ← Citadel capture, passive income (from kingdom.js)
│   ├── districts.js          ← Districts, point-in-polygon
│   ├── poi-render.js         ← POI rendering
│   ├── poi-income.js         ← POI income processing
│   ├── map.html              ← Map UI templates
│   └── territory.html        ← Territory info panel
│
├── world/                   ← World generation & data
│   ├── index.js
│   ├── procedural-engine.js  ← Seed-based generation
│   ├── zone-generator.js     ← Zone/voronoi generation
│   ├── monsters.js           ← Monster generation logic
│   ├── data.js               ← ITEMS_DB, MONSTER_LIBRARY, CITY_ANCHORS, AFFIXES
│   ├── sync-engine.js        ← IndexedDB caching (part 1)
│   ├── sync-cache.js         ← IndexedDB caching (part 2)
│   ├── snapshot-crud.js      ← Snapshot CRUD operations
│   ├── snapshot-activation.js ← Snapshot activation/deactivation
│   ├── generation-service.js  ← World object generation (from generation-service.js)
│   ├── world-info.html       ← City/zone info templates
│   ├── world-cities.json     ← Pre-generated data (unchanged)
│   └── world-cities.js       ← 35K lines — pure data, exempt from 500-line limit
│
├── ui/                      ← Presentation layer
│   ├── index.js
│   ├── hud.js                ← Top bar, bottom nav, debug badge
│   ├── panels.js             ← Menu panels
│   ├── modals.js             ← Item details, confirmations
│   ├── notifications.js      ← Toast notifications, event log
│   ├── online-players.js     ← Online player list
│   ├── hud.html
│   ├── panels.html
│   └── online-players.html
│
├── firebase/                ← Data Access Layer
│   ├── index.js              ← Re-export: initFirebase, repos
│   ├── firebase-init.js      ← Firebase app init, SDK imports
│   ├── auth-service.js       ← Login, isAdmin(), user management
│   ├── player-repo.js        ← Player/character CRUD
│   ├── combat-repo.js        ← Combat records, battle requests
│   ├── world-repo.js         ← Templates, spawned_objects, city_zones
│   ├── rtdb-service.js       ← RTDB: live_players, battles, groups
│   ├── firebase-monitor.js   ← Read/write counter
│   ├── emergency-monitor.js  ← Emergency monitoring
│   └── db-usage.js           ← Database usage tracking UI
│
├── admin/                   ← Admin tools
│   ├── index.js
│   ├── admin.html
│   ├── admin-monsters.js
│   ├── admin-shops.js
│   ├── admin-castles.js
│   ├── admin-citadels.js
│   ├── admin-vaults.js
│   ├── admin-leveling.js
│   ├── admin-bundler.js
│   ├── recipe-adapter.js
│   ├── recipe-ui.js
│   ├── procedural-map-ui.js
│   └── gameplay_*.html       ← Admin templates (moved from gameplay/)
│
└── shared/                  ← Pure utilities (no domain logic)
    ├── constants.js           ← Magic numbers, config
    └── helpers.js             ← Pure utility functions
```

## Event Bus

Central event bus in `core/event-bus.js` replaces all `window.*` globals and inline `onclick` handlers.

### API

```js
import { bus } from '../core/index.js';

bus.on('player:stats-changed', (data) => { ... });
bus.emit('combat:started', { combatId, monsters });
bus.off('combat:started', handler);
```

### Event Catalog

| Event | Producer | Consumers |
|-------|----------|-----------|
| `player:stats-changed` | player/ | ui/, combat/ |
| `player:inventory-changed` | player/ | ui/ |
| `player:save-requested` | player/ | firebase/ |
| `combat:started` | combat/ | map/, ui/ |
| `combat:ended` | combat/ | player/, ui/, map/ |
| `map:position-updated` | map/ | world/, combat/ |
| `world:monsters-loaded` | world/ | map/ |
| `auth:character-selected` | auth/ | player/, core/ |
| `ui:notify` | any module | ui/notifications.js |

### HTML Pattern

```html
<!-- Before: inline onclick → window global -->
<button onclick="openMenu('character')">Hero</button>

<!-- After: data attributes + addEventListener -->
<button data-action="open-menu" data-target="character">Hero</button>
```

Modules register their own listeners via delegated event handling.

## Dependency Rules

```
shared/        ← imports nothing
  ↑
firebase/      ← shared/
  ↑
player/        ← firebase/, shared/
world/         ← firebase/, shared/
auth/          ← firebase/, shared/
  ↑
combat/        ← firebase/, player/, shared/
  ↑
map/           ← firebase/, player/, world/, shared/
  ↑
ui/            ← player/, shared/
  ↑
core/          ← all (orchestration via event bus)
admin/         ← firebase/, shared/ (isolated)
```

### Forbidden Dependencies

- `firebase/` MUST NOT import from domain modules
- `player/` MUST NOT import from combat/, map/, ui/
- `combat/` MUST NOT import from map/, ui/
- Zero circular dependencies allowed
- Cross-module imports ONLY through `index.js`

## File Decomposition Plan

### firebase-service.js (3,944 → 6 files)

| New File | Extracts | ~Lines |
|----------|----------|--------|
| `firebase-init.js` | `initFirebase()`, SDK imports, config, `getDB()`, `getStorageInstance()` | ~150 |
| `auth-service.js` | `isAdmin()`, `getCurrentUser()`, login/logout, `registerPlayerInRTDB()`, `onDisconnect` | ~400 |
| `player-repo.js` | `loadCharacterData()`, `saveCharacterData()`, `fetchLeaderboard()`, character CRUD, invites | ~500 |
| `combat-repo.js` | `createBattleRequest()`, `createUnifiedCombatRTDB()`, combat listeners, `removeArenaRTDB()` | ~500 |
| `world-repo.js` | `getTemplates()`, `getCityZones()`, `saveCityZones()`, `loadStaticMonsters()`, spawned_objects CRUD | ~500 |
| `rtdb-service.js` | `subscribeToPlayersRTDB()`, `syncPositionToRTDB()`, groups RTDB, battle RTDB, arena RTDB | ~500 |

### map.js (2,141 → 5 files)

| New File | Extracts | ~Lines |
|----------|----------|--------|
| `map-init.js` | `initMap()`, tile layer, joystick, base map setup | ~300 |
| `markers.js` | `createPlayerMarker()`, `updateOtherPlayers()`, monster markers, `renderStaticMonsters()` | ~400 |
| `fog.js` | `updateFog()`, `calculateFogRadius()`, fog layer | ~150 |
| `territory.js` | `computeH3Territory()`, `initH3Territory()`, canvas territory layer | ~400 |
| POI split | `poi-render.js` (~300) + `poi-income.js` (~230) | ~500 |

### ui-controller.js (1,998 → 5 files)

| New File | Extracts | ~Lines |
|----------|----------|--------|
| `hud.js` | `updateHUD()`, `updateDebugUI()`, top bar, bottom nav, HP/MP bars | ~350 |
| `panels.js` | `openMenu()`, `closeMenu()`, `updateCharacterPanel()`, `updateMenuHeader()` | ~400 |
| `modals.js` | Item detail modal, confirmation dialogs, encounter dialog | ~300 |
| `notifications.js` | `showNotification()`, `addEventLog()`, `updateEventLogDisplay()` | ~250 |
| `online-players.js` | `renderOnlinePlayersList()`, player list panel | ~200 |

### combat.js (1,533 → 3 files)

| New File | Extracts | ~Lines |
|----------|----------|--------|
| `combat-engine.js` | `startCombat()`, `joinUnifiedCombat()`, combat loop, zone selection, round resolution | ~500 |
| `arena.js` | `createArenaRTDB()`, `checkArenaBoundary()`, `arenaDefeat()`, arena rendering | ~250 |
| `battle-logic.js` | Already exists — pure math, stays as-is | ~280 |

### app.js (1,448 → 3 files)

| New File | Extracts | ~Lines |
|----------|----------|--------|
| `app.js` | Only init sequence — calling modules in correct order | ~200 |
| `game-loops.js` | `updateRegeneration()`, `setupWorldSync()`, income loop | ~250 |
| `save-load.js` → moves to `player/` | `triggerSave()`, `saveGameState()`, BigInt conversion | ~300 |

### Other files 500-1100 lines

| File | Lines | Action |
|------|-------|--------|
| `snapshot-service.js` | 1,109 | Split: `snapshot-crud.js` (~500) + `snapshot-activation.js` (~500) |
| `sync-engine.js` | 1,022 | Split: `sync-engine.js` (~500) + `sync-cache.js` (~500) |
| `admin-recipe-adapter.js` | 763 | Split: `recipe-adapter.js` + `recipe-ui.js` |
| `procedural-map-ui.js` | 720 | Move to `admin/` as-is (admin tool) |
| `poi.js` | 529 | Split: `poi-render.js` + `poi-income.js` |
| Admin files 600-673 | 5 files | Keep as-is (close to limit) |

## HTML Template Decomposition

### index.html (1,120 → 6 files)

| Target | Content | ~Lines |
|--------|---------|--------|
| `core/index.html` | Shell: `<head>`, CDN imports, `<div id="app">`, module `<script>` | ~80 |
| `ui/hud.html` | Top bar, bottom nav, HP/MP bars, debug badge | ~120 |
| `ui/panels.html` | Character panel, inventory, settings, quest panel | ~200 |
| `player/player-panel.html` | Stats allocation, equipment slots | ~150 |
| `combat/combat.html` | Combat screen, zone selectors, victory/defeat | ~200 |
| `auth/character-selection.html` | Already exists — moves as-is | ~150 |

### templates_map.html (3,278 → 5 files)

| Target | Content | ~Lines |
|--------|---------|--------|
| `map/map.html` | Map container, zoom controls, joystick | ~200 |
| `map/territory.html` | Territory info panel, district overlay | ~150 |
| `combat/encounter.html` | Pre-combat dialog, monster info | ~200 |
| `ui/online-players.html` | Online players panel | ~150 |
| `world/world-info.html` | City info, zone stats | ~150 |

### ui-loader.js update

```js
const TEMPLATES = [
  'ui/hud.html',
  'ui/panels.html',
  'ui/online-players.html',
  'player/player-panel.html',
  'combat/combat.html',
  'combat/encounter.html',
  'map/map.html',
  'map/territory.html',
  'world/world-info.html',
];
```

## Migration Phases

### Phase 0: Preparation (no logic changes)
1. Create `shared/` — extract `constants.js`, `helpers.js`
2. Create `core/event-bus.js` — empty bus, wire into `app.js`
3. Create empty `index.js` in each module — re-export from old paths

### Phase 1: Independent modules (no external dependencies)
4. `firebase/` — split `firebase-service.js` (3,944 lines) into 6 files
5. `player/` — extract `game-state.js`, `stats.js`, `inventory.js`, `save-load.js`

### Phase 2: Domain modules
6. `combat/` — move and split `combat.js`, `battle-logic.js`, `pvp.js`, `groups.js`
7. `world/` — move `monsters.js`, `sync-engine.js`, `data.js`, procedural files
8. `map/` — split `map.js` (2,141 lines), move `districts.js`

### Phase 3: UI and auth
9. `auth/` — move `character-selection.js`, `login.html`
10. `ui/` — split `ui-controller.js` (1,998 lines) into 5 files

### Phase 4: Cleanup
11. `core/app.js` — slim down to init sequence only
12. Event bus wiring — replace `window.*` globals with `data-action` + `addEventListener`
13. Delete `bridge.js` — when all inline onclick replaced
14. HTML templates — split `index.html` and `templates_map.html` into module templates
15. `admin/` — split files >500 lines, update import paths

### Phase 5: Verification
16. Run `graphify update .` — verify new graph
17. Full browser test — all features work
18. Update `CLAUDE.md` — new structure

## Expected Results

| Metric | Before | After |
|--------|--------|-------|
| Files > 500 lines | 19 | 0 |
| Modules with clear boundaries | 5 (blurry) | 9 (strict) |
| Circular dependencies | Unknown | 0 |
| `window.*` globals | 80+ | 0 |
| God nodes (30+ edges) | 3 | 0 |
| Graphify cohesion (avg) | 0.04-0.05 | Target: 0.3+ |
| Total JS files | 82 | ~54 |
| Largest file (lines) | 3,944 | ≤500 |

## Preservation Rules

These must NOT change during refactoring:

1. **Combat math** — `battle-logic.js` pure functions untouched
2. **BigInt XP** — serialization/deserialization preserved
3. **Save system** — `triggerSave()` debounce + Firestore write pattern
4. **Combat reconnection** — localStorage + RTDB status check flow
5. **PvP/Group combat** — RTDB sync patterns unchanged
6. **Firebase Security Rules** — no changes to `firebase/firestore.rules`, `database.rules.json`, `storage.rules`
7. **Admin modules** — backward compatible, same functionality
8. **Init sequence** — same order of operations in `app.js`
9. **GPS flow** — real coords or Berlin fallback
10. **Character storage** — Firestore paths unchanged
