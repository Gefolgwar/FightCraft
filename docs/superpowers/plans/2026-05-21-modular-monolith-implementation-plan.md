# Modular Monolith Refactoring — Implementation Plan

**Date:** 2026-05-21
**Status:** Draft
**Base spec:** `docs/superpowers/specs/2026-05-21-modular-monolith-refactoring-design.md`
**Branch:** dev

> This plan OVERRIDES the design spec where noted. It is the authoritative
> source for implementation ordering, file placement, and verification.

---

## Spec Corrections Summary

| Spec claim | Actual (from codebase audit) | Plan decision |
|---|---|---|
| 9 modules | 10 required — `world/` and `procedural/` are distinct domains | 10 modules |
| ~80 window.* globals | 228 JS assignments + 114 inline onclick = **342 total** | Game modules only; admin keeps window.* |
| 25 files unmapped | Verified: 20 real files + 5 dead code | Dead code deleted Phase 0 |
| Event bus for init | Init is 18 sequential steps; bus would create race conditions | Sequential calls for init; bus for runtime only |
| `generation-service.js` placement | Zero importers — dead code | DELETE |
| `snapshot-service.js` importers | Dynamic import in `templates_map.html` | Stays; moves to `world/` |
| `discovery-service.js` placement | Imports from `core/h3-spatial.js` AND `map/overpass-service.js` | Stays in `core/` to avoid circular dep |

---

## 1. Target Module Structure (10 modules)

```
www/
├── index.html                  ← Redirect to core/index.html
├── css/style.css
├── assets/
│
├── shared/                     ← [NEW] Pure utilities, zero domain logic
│   ├── index.js
│   ├── constants.js            ← magic numbers, config values
│   ├── helpers.js              ← pure utility functions
│   └── random.js               ← SeededRandom class (from core/random.js, 36 lines)
│
├── core/                       ← Application foundation & orchestration
│   ├── index.js
│   ├── index.html              ← TRUE entry point (thin shell, ~80 lines)
│   ├── app.js                  ← Slim init sequence (~200 lines)
│   ├── event-bus.js            ← [NEW] Central event bus
│   ├── game-loops.js           ← [NEW] Extracted regen/income/world-sync loops
│   ├── ui-loader.js            ← HTML template injection (from auth-ui/)
│   ├── bridge.js               ← Window global registry (SHIM — deleted Phase 4)
│   ├── logger.js               ← Console interceptor
│   ├── diagnostics.js          ← Runtime diagnostics
│   ├── geometry-utils.js       ← Spatial helpers
│   ├── capacitor.js            ← Capacitor stub
│   └── discovery-service.js    ← H3 cell discovery (stays: imports h3-spatial + overpass)
│
├── auth/                       ← [RENAME from auth-ui/] Authentication & character mgmt
│   ├── index.js
│   ├── login.js                ← Firebase auth flow
│   ├── character-selection.js  ← Multi-character CRUD
│   ├── login.html
│   └── character-selection.html ← (from character-selection-ui.html)
│
├── player/                     ← [NEW] Player state & progression
│   ├── index.js
│   ├── game-state.js           ← State singleton (from core/gameState.js, ~200 lines)
│   ├── stats.js                ← [NEW] recalculateStats() extracted
│   ├── inventory.js            ← [NEW] Item add/remove/equip extracted
│   └── save-load.js            ← [NEW] triggerSave, saveGameState, BigInt XP
│
├── combat/                     ← [NEW] Battle system
│   ├── index.js
│   ├── combat-engine.js        ← [NEW] Core combat loop, zone resolution (~500 lines)
│   ├── battle-logic.js         ← Pure math (from gameplay/, unchanged)
│   ├── pvp.js                  ← PvP (from gameplay/)
│   ├── groups.js               ← Group/party (from gameplay/)
│   └── arena.js                ← [NEW] Arena boundary, creation/cleanup
│
├── map/                        ← Geography & rendering
│   ├── index.js
│   ├── map-init.js             ← [NEW] Leaflet init, base layer
│   ├── markers.js              ← [NEW] Player/monster/POI markers
│   ├── fog.js                  ← [NEW] Fog of war
│   ├── territory.js            ← [NEW] H3 territory, canvas computation
│   ├── territory-canvas.js     ← Canvas territory layer (stays)
│   ├── territory-service.js    ← Territory management (stays)
│   ├── canvas-renderer.js      ← CanvasEntityLayer (stays, 507 lines — borderline, acceptable)
│   ├── kingdom.js              ← Citadel capture, passive income (stays)
│   ├── districts.js            ← Districts, point-in-polygon (stays)
│   ├── poi-render.js           ← [NEW] POI rendering (split from poi.js)
│   ├── poi-income.js           ← [NEW] POI income processing (split from poi.js)
│   └── overpass-service.js     ← Overpass API integration (stays, currently disabled)
│
├── world/                      ← World data, sync, snapshots
│   ├── index.js
│   ├── data.js                 ← ITEMS_DB, MONSTER_LIBRARY, CITY_ANCHORS (from gameplay/)
│   ├── monsters.js             ← Monster generation logic (from gameplay/)
│   ├── sync-engine.js          ← IndexedDB caching part 1 (from gameplay/, ~500 lines)
│   ├── sync-cache.js           ← [NEW] IndexedDB caching part 2 (split)
│   ├── snapshot-service.js     ← Chunked snapshot arch (from firebase/, ~500 lines)
│   ├── snapshot-activation.js  ← [NEW] Snapshot activation (split from snapshot-service.js)
│   ├── snapshot-recipe.js      ← Recipe CRUD (from gameplay/, needs split)
│   ├── snapshot-recipe-ui.js   ← [NEW] Recipe UI helpers (split from snapshot-recipe.js)
│   ├── snapshot-stats.js       ← Stats computation (from gameplay/)
│   ├── world-merge.js          ← Merge logic (from gameplay/)
│   ├── world-cities-loader.js  ← City data loader (from gameplay/)
│   ├── world_cities.js         ← 35K lines pure data (from gameplay/, exempt from 500-line limit)
│   ├── world_cities.json       ← Pre-generated data (from gameplay/)
│   ├── world_cities_boundaries.json
│   └── world_cities_pois.json
│
├── procedural/                 ← [NEW] Procedural generation engines
│   ├── index.js
│   ├── h3-spatial.js           ← H3 primitives (from core/)
│   ├── h3-territory.js         ← Territory computation (from core/)
│   ├── procedural-engine.js    ← V1 monster generation (from core/)
│   ├── procedural-engine-v2.js ← V2 object/citadel generation (from core/, needs split)
│   ├── procedural-v2-citadels.js ← [NEW] Citadel generation (split from v2)
│   ├── procedural-world-renderer.js ← Viewport rendering (from core/)
│   ├── zone-engine.js          ← Zone generation (from core/)
│   ├── zone-generator.js       ← Zone/voronoi generation (from gameplay/)
│   └── territory-math.js       ← Pure geometry math (from core/)
│
├── firebase/                   ← Data Access Layer
│   ├── index.js
│   ├── firebase-init.js        ← [NEW] Firebase app init, SDK imports, config
│   ├── auth-service.js         ← [NEW] isAdmin(), getCurrentUser(), login/logout, RTDB registration
│   ├── player-repo.js          ← [NEW] Player/character CRUD, invites
│   ├── combat-repo.js          ← [NEW] Combat records, battle requests
│   ├── world-repo.js           ← [NEW] Templates, spawned_objects, city_zones
│   ├── rtdb-service.js         ← [NEW] RTDB: live_players, battles, groups, arenas
│   ├── firebase-monitor.js     ← Read/write counter (stays)
│   ├── emergency-monitor.js    ← Emergency monitoring (stays)
│   ├── db-usage.js             ← Database usage tracking UI (stays)
│   └── entity-config-generator.js ← Entity config (stays)
│
├── ui/                         ← [NEW] Presentation layer
│   ├── index.js
│   ├── hud.js                  ← [NEW] Top bar, bottom nav, HP/MP bars
│   ├── panels.js               ← [NEW] Menu panels
│   ├── modals.js               ← [NEW] Item details, confirmations
│   ├── notifications.js        ← [NEW] Toast notifications, event log
│   └── online-players.js       ← [NEW] Online player list
│
├── admin/                      ← Admin tools (isolated, keeps window.* pattern)
│   ├── index.js
│   ├── admin.html
│   ├── admin-monsters.js
│   ├── admin-shops.js
│   ├── admin-castles.js
│   ├── admin-citadels.js
│   ├── admin-vaults.js
│   ├── admin-leveling.js
│   ├── admin-bundler.js
│   ├── admin-core.js
│   ├── admin-entity-config.js
│   ├── admin-validators.js
│   ├── admin-world.js
│   ├── admin-citadel-generator.js
│   ├── admin-recipe-adapter.js ← (needs split: 763 lines)
│   ├── admin-recipe-ui.js      ← [NEW] Recipe UI (split from adapter)
│   ├── procedural-map-ui.js    ← (from map/, 720 lines)
│   ├── local-snapshots.js      ← (from maintenance/)
│   ├── components/
│   │   ├── admin-guard.js      ← Web component (from www/components/)
│   │   └── admin-header.js     ← Web component (from www/components/)
│   ├── backup-firestore.js
│   ├── restore-firestore.js
│   ├── gameplay_castle.html
│   ├── gameplay_citadels.html
│   ├── gameplay_leveling.html
│   ├── gameplay_monsters.html
│   ├── gameplay_shops.html
│   ├── gameplay_vaults.html
│   ├── backup.html
│   ├── db-usage.html
│   ├── migrate-monsters.html
│   ├── procedural-demo.html
│   └── (remaining maintenance scripts)
│
└── tests/                      ← Test pages (stays)
    └── territory-math.test.html
```

---

## 2. Updated Dependency Graph

```
Layer 0 (no deps):     shared/
                          |
Layer 1:               firebase/  ← shared/
                       procedural/ ← shared/, world/data.js (MONSTER_LIBRARY only)
                          |
Layer 2:               player/  ← firebase/, shared/
                       world/   ← firebase/, shared/, procedural/
                       auth/    ← firebase/, shared/
                          |
Layer 3:               combat/  ← firebase/, player/, shared/
                          |
Layer 4:               map/     ← firebase/, player/, world/, procedural/, shared/
                          |
Layer 5:               ui/      ← player/, shared/
                          |
Layer 6 (orchestrator): core/   ← all modules (sequential init + event bus)
                       admin/   ← firebase/, shared/, procedural/, world/ (isolated pages)
```

### Forbidden dependencies (enforced by code review)

- `shared/` MUST NOT import from any other module
- `firebase/` MUST NOT import from domain modules (player, combat, map, world, procedural)
- `player/` MUST NOT import from combat/, map/, ui/, world/
- `combat/` MUST NOT import from map/, ui/
- `procedural/` MUST NOT import from map/, combat/, player/ (only shared/ + world/data.js)
- No circular imports anywhere
- Cross-module imports ONLY through `index.js`

### Known cross-cut: `discovery-service.js`

`core/discovery-service.js` imports from `procedural/h3-spatial.js` AND `map/overpass-service.js`.
This creates core/ -> map/ and core/ -> procedural/ edges, which is acceptable because core/ is
the orchestrator layer. Moving it to procedural/ would create procedural/ -> map/; moving it to
map/ would obscure its role as a discovery orchestrator. It stays in core/.

### Known cross-cut: `snapshot-stats.js`

Currently `firebase-service.js` imports `computeSnapshotStats` from `gameplay/snapshot-stats.js`.
After refactoring, `snapshot-stats.js` moves to `world/`. The firebase/ decomposition must
eliminate this dependency — `world-repo.js` calls `computeSnapshotStats` internally or accepts
it as a parameter.

---

## 3. Implementation Steps

### Conventions for every step

- **The app MUST work after each step.** No multi-step atomic operations that leave
  the app broken in between.
- **Re-export shims are mandatory.** When moving file `A` from old path to new path,
  the old path gets a shim: `export { ... } from '../new-path/A.js';`
- **Shims are cleaned up in a dedicated step** after all modules are in place.
- **Each step = one committable unit.** The commit message follows the convention:
  `refactor(module): description`

---

### Phase 0: Dead Code Deletion

> Remove files with zero importers. This reduces noise and prevents wasted effort
> placing dead code into new modules. Lowest risk — nothing depends on these files.

#### Step 0.1: Delete dead JS files (~1,279 lines)

**Files to delete:**
| File | Lines | Evidence |
|------|-------|----------|
| `www/auth-ui/ui.js` | 164 | Zero importers, zero script tags. Duplicates ui-controller.js |
| `www/gameplay/defeated-state-manager.js` | 197 | Zero importers. Only self-referencing console.warn |
| `www/gameplay/entity-control-center.js` | 168 | Zero importers, zero grep matches |
| `www/gameplay/procedural-world-client.js` | 454 | Zero importers. Superseded by procedural-engine-v2.js |
| `www/gameplay/generation-service.js` | 296 | Zero importers. Comment says "Call from admin-monsters.js" but admin-monsters.js does not |

**Verification:**
- `grep -rn "filename" www/` for each file returns zero external references
- App loads normally: login -> character select -> map
- No new console errors

**What can break:** Nothing. These files are never loaded.

---

### Phase 1: Foundation — `shared/` and `event-bus`

#### Step 1.1: Create `shared/` module

**Create:**
- `www/shared/index.js` — re-exports
- `www/shared/constants.js` — extract magic numbers from `app.js`, `combat.js`, `map.js`
  (SAVE_DEBOUNCE_MS, REGEN_INTERVAL_MS, ARENA_RADIUS_M, etc.)
- `www/shared/helpers.js` — extract pure utility functions (formatNumber, clamp, lerp, etc.)

**Move:**
- `www/core/random.js` -> `www/shared/random.js`
- Leave shim at `www/core/random.js`: `export { SeededRandom } from '../shared/random.js';`

**Verification:**
- `www/gameplay/sync-engine.js` dynamic import of `../core/random.js` still works (shim)
- `www/maintenance/admin-world.js` import still works (shim)
- App loads normally

**What can break:** Imports of `random.js` if shim is wrong.

#### Step 1.2: Create `core/event-bus.js`

**Create:**
- `www/core/event-bus.js` — EventBus class with `on()`, `off()`, `emit()`, `once()`

```js
// core/event-bus.js
class EventBus {
  #listeners = new Map();
  on(event, fn)  { ... }
  off(event, fn) { ... }
  emit(event, data) { ... }
  once(event, fn) { ... }
}
export const bus = new EventBus();
```

**Wire into `app.js`:** Import bus, no usage yet. Just ensure it loads without error.

**Verification:**
- `bus.emit('test', {})` in console works
- App loads normally
- No console errors

**What can break:** Nothing — bus is unused at this point.

---

### Phase 2: `firebase/` decomposition

> This is the highest-risk phase. `firebase-service.js` (3,944 lines) is the largest file
> and is imported by almost everything. The decomposition must be exact.

#### Step 2.1: Create `firebase/firebase-init.js`

**Extract from `firebase-service.js`:**
- `initFirebase()`, SDK imports, config object, `getDB()`, `getStorageInstance()`, `getAuth()`
- All `import ... from "https://www.gstatic.com/firebasejs/..."` statements

**Create:** `www/firebase/firebase-init.js` (~150 lines)
**Create:** `www/firebase/index.js` — re-exports everything from all firebase/ files

**Modify:** `firebase-service.js` — replace SDK imports with
`import { getDB, ... } from './firebase-init.js';`

**Verification:**
- App loads, Firebase connection established
- `getDB()` returns valid Firestore instance
- Login works

**What can break:** Every file that imports from `firebase-service.js`. The key is that
`firebase-service.js` still exports everything — it just internally delegates to `firebase-init.js`.

#### Step 2.2: Create `firebase/auth-service.js`

**Extract from `firebase-service.js`:**
- `isAdmin()`, `getCurrentUser()`, `signInWithGoogle()`, `signOut()`
- `registerPlayerInRTDB()`, `onDisconnect` setup
- Auth state listener

**Create:** `www/firebase/auth-service.js` (~400 lines)
**Update:** `firebase-service.js` re-exports from `auth-service.js`

**Verification:**
- Login flow works
- `isAdmin()` returns correct value
- Player appears in RTDB `live_players` after login
- Disconnect cleanup works (close tab, reopen)

**What can break:** Auth flow, admin checks, RTDB presence.

#### Step 2.3: Create `firebase/player-repo.js`

**Extract from `firebase-service.js`:**
- `loadCharacterData()`, `saveCharacterData()`, `createCharacter()`, `deleteCharacter()`
- `fetchLeaderboard()`, character list queries
- Invite CRUD (`users/{uid}/invites/`)

**Create:** `www/firebase/player-repo.js` (~500 lines)
**Update:** `firebase-service.js` re-exports

**Verification:**
- Character create/select/delete works
- Save cycle works (make changes, wait 5s, reload — changes persist)
- Leaderboard loads

**What can break:** Character management, save/load, invites.

#### Step 2.4: Create `firebase/combat-repo.js`

**Extract from `firebase-service.js`:**
- `createBattleRequest()`, `createUnifiedCombatRTDB()`, combat listeners
- `removeArenaRTDB()`, arena CRUD
- Combat record writes to Firestore `combats/`

**Create:** `www/firebase/combat-repo.js` (~500 lines)
**Update:** `firebase-service.js` re-exports

**Verification:**
- PvE combat starts and resolves
- Arena markers appear on map
- Combat record saved to Firestore

**What can break:** Combat initiation, arena rendering, PvP.

#### Step 2.5: Create `firebase/world-repo.js`

**Extract from `firebase-service.js`:**
- `getTemplates()`, `getCityZones()`, `saveCityZones()`
- `loadStaticMonsters()`, `fetchSpawnedObjectsOnce()`
- `spawned_objects` CRUD, `defeatedAt` updates
- Template CRUD
- World chunk operations

**Important:** This file must NOT import `snapshot-stats.js`. If `computeSnapshotStats` is
currently called inside these functions, accept it as a parameter or move the call site to
the caller.

**Create:** `www/firebase/world-repo.js` (~500 lines)
**Update:** `firebase-service.js` re-exports

**Verification:**
- Monsters load on map
- Templates load (admin panel works)
- Monster defeat writes `defeatedAt`
- City zones load

**What can break:** Monster spawning, template loading, world data.

#### Step 2.6: Create `firebase/rtdb-service.js`

**Extract from `firebase-service.js`:**
- `subscribeToPlayersRTDB()`, `syncPositionToRTDB()`, player position updates
- Group RTDB operations (create, join, leave, invite)
- Battle RTDB listeners
- Arena RTDB listeners

**Create:** `www/firebase/rtdb-service.js` (~500 lines)
**Update:** `firebase-service.js` re-exports

**Verification:**
- Other players visible on map
- Player position updates in real-time
- Group create/join works
- Arena listeners fire

**What can break:** Multiplayer visibility, groups, real-time combat sync.

#### Step 2.7: Verify `firebase-service.js` is now a thin re-export shell

After steps 2.1-2.6, `firebase-service.js` should be <100 lines of re-exports.
All external files still import from `firebase-service.js` — no import paths changed yet.

**Verification:**
- Full app flow: login -> character -> map -> combat -> save
- `wc -l www/firebase/firebase-service.js` < 100
- No console errors

---

### Phase 3: `procedural/` module

> These files are currently scattered across `core/` and `gameplay/`. They form a
> cohesive procedural generation domain with clear boundaries.

#### Step 3.1: Create `procedural/` directory and move H3 files

**Move:**
- `www/core/h3-spatial.js` -> `www/procedural/h3-spatial.js`
- `www/core/h3-territory.js` -> `www/procedural/h3-territory.js`
- `www/core/territory-math.js` -> `www/procedural/territory-math.js`

**Shims at old paths:**
- `www/core/h3-spatial.js`: `export { ... } from '../procedural/h3-spatial.js';`
- `www/core/h3-territory.js`: `export { ... } from '../procedural/h3-territory.js';`
- `www/core/territory-math.js`: `export { ... } from '../procedural/territory-math.js';`

**Create:** `www/procedural/index.js` — re-exports public API

**Verification:**
- Map renders with H3 territory overlay
- Territory service still works
- discovery-service.js still resolves (imports via shim)

**What can break:** Any file importing h3-spatial, h3-territory, or territory-math.
Shims prevent this.

#### Step 3.2: Move procedural engines

**Move:**
- `www/core/procedural-engine.js` -> `www/procedural/procedural-engine.js`
- `www/core/procedural-engine-v2.js` -> `www/procedural/procedural-engine-v2.js`
- `www/core/procedural-world-renderer.js` -> `www/procedural/procedural-world-renderer.js`
- `www/core/zone-engine.js` -> `www/procedural/zone-engine.js`
- `www/gameplay/zone-generator.js` -> `www/procedural/zone-generator.js`

**Shims at all old paths.**

**Update internal imports:** All moved files now import `h3-spatial.js` from `./h3-spatial.js`
(same directory) instead of via shim.

**Note:** `procedural-engine.js` imports `MONSTER_LIBRARY` from `../gameplay/data.js`.
After `data.js` moves to `world/` (Phase 5), this becomes `../world/data.js`. For now, it
keeps importing from `../gameplay/data.js`.

**Verification:**
- Procedural monsters spawn correctly
- Zone generation works (admin citadel generator)
- Procedural map UI works in admin

**What can break:** Monster spawning, zone rendering. Shims prevent breakage.

#### Step 3.3: Split `procedural-engine-v2.js` (513 lines -> 2 files)

**Split:**
- `procedural-engine-v2.js` (~350 lines) — core engine: PRNG, seed combining,
  `generateObjectsInCell()`, `generateObjectsInRadius()`
- `procedural-v2-citadels.js` (~180 lines) — `generateCitadelsInBoundary()`,
  `generateCitadelsInRadius()`, citadel-specific logic

**Update:** `zone-engine.js` and `procedural-world-renderer.js` import citadel functions
from `./procedural-v2-citadels.js`.

**Verification:**
- Citadel generation works
- Object generation works
- Both engines produce same output as before

**What can break:** Citadel generation if split boundary is wrong. Test in admin UI.

---

### Phase 4: `player/` module

#### Step 4.1: Create `player/game-state.js`

**Move:** `www/core/gameState.js` -> `www/player/game-state.js`
**Shim:** `www/core/gameState.js` -> re-exports from `../player/game-state.js`

**Create:** `www/player/index.js`

This is the most heavily-imported file in the codebase. The shim is critical.

**Verification:**
- `gameState` singleton accessible everywhere
- Stats display correctly in HUD
- No undefined errors on gameState properties

**What can break:** Everything. The shim MUST be exact.

#### Step 4.2: Create `player/stats.js`

**Extract from `gameState.js`:**
- `recalculateStats()` and all stat computation logic
- Equipment bonus calculations
- Level-up threshold computation

**Keep in `game-state.js`:** State object, mutations, property accessors.

**Verification:**
- Stats recalculate after equipping items
- Level-up thresholds correct
- HUD shows correct HP/MP/stats

**What can break:** Stat calculation, level-up, equipment bonuses.

#### Step 4.3: Create `player/inventory.js`

**Extract from `gameState.js`** (or from functions scattered across `combat.js` / `ui-controller.js`):
- `addItem()`, `removeItem()`, `equipItem()`, `unequipItem()`
- Inventory slot management

**Verification:**
- Pick up loot after combat
- Equip/unequip items
- Inventory panel shows correct items

**What can break:** Loot, equipment management.

#### Step 4.4: Create `player/save-load.js`

**Extract from `app.js`:**
- `triggerSave()`, `saveGameState()`, `loadGameState()`
- BigInt XP serialization (`xp.toString()`) and deserialization (`BigInt(xp)`)
- Debounce logic (5s inactivity -> Firestore write)

**Verification:**
- Changes persist after reload
- XP displays correctly (BigInt)
- Save triggers after 5s of inactivity
- No double-saves

**What can break:** Save/load, XP corruption if BigInt handling breaks.

---

### Phase 5: `world/` module

#### Step 5.1: Move data and monster files

**Move:**
- `www/gameplay/data.js` -> `www/world/data.js`
- `www/gameplay/monsters.js` -> `www/world/monsters.js`
- `www/gameplay/world-merge.js` -> `www/world/world-merge.js`
- `www/gameplay/world-cities-loader.js` -> `www/world/world-cities-loader.js`
- `www/gameplay/world_cities.js` -> `www/world/world_cities.js`
- `www/gameplay/world_cities.json` -> `www/world/world_cities.json`
- `www/gameplay/world_cities_boundaries.json` -> `www/world/world_cities_boundaries.json`
- `www/gameplay/world_cities_pois.json` -> `www/world/world_cities_pois.json`

**Shims at all old paths.**

**Create:** `www/world/index.js`

**Update:** `procedural/procedural-engine.js` import of `MONSTER_LIBRARY` now points to
`../world/data.js` (remove the shim dependency).

**Verification:**
- Monsters render on map
- Data constants accessible (ITEMS_DB, MONSTER_LIBRARY)
- World cities data loads
- Procedural engine still works with MONSTER_LIBRARY

**What can break:** Any file importing from `gameplay/data.js`, `gameplay/monsters.js`.
Shims prevent breakage.

#### Step 5.2: Move and split sync-engine

**Move:** `www/gameplay/sync-engine.js` -> `www/world/sync-engine.js`
**Shim at old path.**

**Split:**
- `www/world/sync-engine.js` (~500 lines) — core SyncEngine class, IndexedDB operations,
  bundle loading, initialization
- `www/world/sync-cache.js` (~500 lines) — cache management, invalidation, TTL,
  storage quota handling

**Verification:**
- SyncEngine initializes at boot
- Cached data loads from IndexedDB (check Network tab — no redundant Firestore reads)
- Cache invalidation works (change data, reload)

**What can break:** Startup performance, Firestore read count regression.

#### Step 5.3: Move snapshot files

**Move:**
- `www/firebase/snapshot-service.js` -> `www/world/snapshot-service.js`
- `www/gameplay/snapshot-recipe.js` -> `www/world/snapshot-recipe.js`
- `www/gameplay/snapshot-stats.js` -> `www/world/snapshot-stats.js`

**Shims at old paths.**

**Split `snapshot-service.js` (1,109 lines):**
- `www/world/snapshot-service.js` (~550 lines) — CRUD operations, chunk management
- `www/world/snapshot-activation.js` (~550 lines) — activation, deactivation, entity spawning

**Split `snapshot-recipe.js` (561 lines):**
- `www/world/snapshot-recipe.js` (~350 lines) — recipe data model, CRUD, loading
- `www/world/snapshot-recipe-ui.js` (~210 lines) — recipe UI helpers, form rendering

**Verification:**
- Snapshot creation works (admin)
- Snapshot activation spawns entities
- Recipe loading works
- Stats computation returns correct values

**What can break:** Snapshot workflow, recipe management. Test via admin panel.

---

### Phase 6: `combat/` module

#### Step 6.1: Move `battle-logic.js`, `pvp.js`, `groups.js`

**Move:**
- `www/gameplay/battle-logic.js` -> `www/combat/battle-logic.js`
- `www/gameplay/pvp.js` -> `www/combat/pvp.js`
- `www/gameplay/groups.js` -> `www/combat/groups.js`

**Shims at old paths.**

**Create:** `www/combat/index.js`

**Verification:**
- PvE combat damage calculation unchanged
- PvP battle request flow works
- Group create/join/leave works

**What can break:** Combat math, PvP flow, group management.

#### Step 6.2: Split `combat.js` (1,533 lines -> 2 files)

**Move:** `www/gameplay/combat.js` -> `www/combat/` (not yet split — first move)
**Shim at old path.**

**Split:**
- `www/combat/combat-engine.js` (~500 lines) — `startCombat()`, `joinUnifiedCombat()`,
  combat loop, zone selection, round resolution, loot distribution
- `www/combat/arena.js` (~250 lines) — `createArenaRTDB()`, `checkArenaBoundary()`,
  `arenaDefeat()`, arena rendering helpers

The remaining combat.js (~780 lines) stays as orchestration between engine + arena + pvp.
If still >500 lines, further split into `combat-ui.js` for DOM manipulation.

**Verification:**
- PvE: encounter monster -> combat screen -> zone select -> resolve -> victory/defeat
- Arena: 50m boundary enforced, leaving = auto-defeat
- Combat reconnection works (refresh during combat)

**What can break:** Combat flow, arena boundary checks, reconnection.

---

### Phase 7: `map/` decomposition

#### Step 7.1: Split `map.js` (2,141 lines -> 4 files)

**Create from `map.js`:**
- `www/map/map-init.js` (~300 lines) — `initMap()`, tile layer, joystick, base map setup
- `www/map/markers.js` (~400 lines) — `createPlayerMarker()`, `updateOtherPlayers()`,
  monster markers, `renderStaticMonsters()`
- `www/map/fog.js` (~150 lines) — `updateFog()`, `calculateFogRadius()`, fog layer

**Keep in `map.js`:** Thin orchestration that imports from the new files, or delete
`map.js` and have `map/index.js` re-export.

**Update:** `www/map/index.js` re-exports public API.

**Verification:**
- Map renders with correct tile layer
- Player marker appears at GPS position
- Other player markers update in real-time
- Monster markers visible
- Fog of war works
- Joystick works (mobile)

**What can break:** Map rendering, marker placement, fog. This is a high-visibility change.

#### Step 7.2: Split `poi.js` (529 lines -> 2 files)

**Split:**
- `www/map/poi-render.js` (~300 lines) — POI marker creation, icon assignment, popup content
- `www/map/poi-income.js` (~230 lines) — POI income processing, collection logic

**Delete:** `www/map/poi.js` after split.

**Verification:**
- POI markers render on map
- POI income collection works
- POI popups show correct info

**What can break:** POI rendering, income collection.

#### Step 7.3: Create `map/territory.js`

**Extract from `map.js` (if not already in Step 7.1):**
- `computeH3Territory()`, `initH3Territory()`
- Territory overlay computation (delegates to `territory-canvas.js` for rendering)

Note: `territory-canvas.js`, `territory-service.js`, `canvas-renderer.js`, `kingdom.js`,
`districts.js`, `overpass-service.js` stay in `map/` at their current paths — they are
already properly placed.

**Verification:**
- H3 territory overlay renders
- Territory ownership display works
- Kingdom/citadel mechanics work

**What can break:** Territory rendering, H3 overlay.

---

### Phase 8: `auth/` module

#### Step 8.1: Rename `auth-ui/` to `auth/`

**Rename directory:** `www/auth-ui/` -> `www/auth/`

**Move:**
- `www/auth-ui/character-selection.js` -> `www/auth/character-selection.js`
- `www/auth-ui/character-selection-ui.html` -> `www/auth/character-selection.html`
- `www/auth-ui/login.html` -> `www/auth/login.html`
- `www/auth-ui/ui-loader.js` -> `www/core/ui-loader.js` (moves to core — it's init infrastructure)
- `www/auth-ui/ui-controller.js` -> stays temporarily until Phase 9

**Shim:** Create `www/auth-ui/` directory with re-export shims for all moved files.

**Create:** `www/auth/index.js`, `www/auth/login.js` (extract auth flow from character-selection.js
or firebase-service.js as needed).

**Update:** `www/core/index.html` script tag for `ui-loader.js` from `../auth-ui/ui-loader.js`
to `./ui-loader.js`.

**Verification:**
- Login page loads at `auth/login.html`
- Character selection works
- HTML templates inject correctly (ui-loader.js in new path)

**What can break:** Login flow, HTML template injection, character selection.

---

### Phase 9: `ui/` decomposition

#### Step 9.1: Split `ui-controller.js` (1,998 lines -> 5 files)

**Create from `ui-controller.js`:**
- `www/ui/hud.js` (~350 lines) — `updateHUD()`, `updateDebugUI()`, top bar, bottom nav, bars
- `www/ui/panels.js` (~400 lines) — `openMenu()`, `closeMenu()`, `updateCharacterPanel()`
- `www/ui/modals.js` (~300 lines) — item detail modal, confirmation dialogs, encounter dialog
- `www/ui/notifications.js` (~250 lines) — `showNotification()`, `addEventLog()`
- `www/ui/online-players.js` (~200 lines) — `renderOnlinePlayersList()`

**Create:** `www/ui/index.js`

**Shim:** `www/auth-ui/ui-controller.js` re-exports everything from `../ui/index.js`.

**Verification:**
- HUD renders correctly (HP/MP bars, gold, level)
- Menu panels open/close (character, inventory, settings)
- Item detail modal works
- Notifications appear
- Online player list shows connected players

**What can break:** All UI. This is the second-highest-risk step after firebase/ decomposition.
Test every panel and modal.

---

### Phase 10: `admin/` consolidation

#### Step 10.1: Move admin files to `admin/`

**Move:**
- `www/maintenance/admin-*.js` -> `www/admin/` (all admin JS)
- `www/maintenance/*.html` -> `www/admin/` (admin HTML pages)
- `www/maintenance/backup-firestore.js` -> `www/admin/`
- `www/maintenance/restore-firestore.js` -> `www/admin/`
- `www/maintenance/local-snapshots.js` -> `www/admin/`
- `www/maintenance/cleanup-*.js` -> `www/admin/`
- `www/maintenance/deep-nuke.js` -> `www/admin/`
- `www/maintenance/diagnose-multiplayer.js` -> `www/admin/`
- `www/maintenance/emergency-cleanup.js` -> `www/admin/`
- `www/maintenance/global-cleanup.js` -> `www/admin/`
- `www/maintenance/migrate-monsters-script.js` -> `www/admin/`
- `www/maintenance/nuke-all-others.js` -> `www/admin/`
- `www/maintenance/restore-char.js` -> `www/admin/`
- `www/maintenance/template-bulk-actions.js` -> `www/admin/`
- `www/maintenance/test-character-selection.js` -> `www/admin/`
- `www/maintenance/__test-globals.js` -> `www/admin/`
- `www/map/procedural-map-ui.js` -> `www/admin/procedural-map-ui.js`
- `www/gameplay/gameplay_*.html` -> `www/admin/`
- `www/components/admin-guard.js` -> `www/admin/components/admin-guard.js`
- `www/components/admin-header.js` -> `www/admin/components/admin-header.js`

**Update:** All admin HTML `<script>` src paths to use new relative paths.
**Update:** `gameplay_*.html` `<script>` tags for admin-header.js: `../components/admin-header.js`
-> `./components/admin-header.js`

**Shims at old paths for JS files referenced by remaining code.**

**Verification:**
- Admin panel loads at `admin/admin.html`
- Each admin sub-page works (monsters, shops, castles, citadels, vaults, leveling)
- Backup/restore pages work
- Procedural map UI works

**What can break:** Admin page navigation, script loading paths. All admin pages must be
individually tested.

#### Step 10.2: Split `admin-recipe-adapter.js` (763 lines -> 2 files)

**Split:**
- `www/admin/admin-recipe-adapter.js` (~450 lines) — data logic, Firebase operations
- `www/admin/admin-recipe-ui.js` (~310 lines) — UI rendering, form handling

**Verification:**
- Recipe management works in admin panel
- Recipe create/edit/delete flow

**What can break:** Recipe adapter UI.

---

### Phase 11: `core/app.js` slim-down

#### Step 11.1: Extract game loops

**Extract from `app.js`:**
- `updateRegeneration()` — HP/MP regen tick (1s interval)
- `setupWorldSync()` — world data sync loop
- Income loop — passive income tick
- Loop start/stop logic

**Create:** `www/core/game-loops.js` (~250 lines)

**Resulting `app.js`:** ~200 lines — pure init sequence calling modules in order.

**Verification:**
- HP/MP regeneration works
- Passive income ticks
- World sync loop fires
- App.js is <250 lines

**What can break:** Regen, income, world sync if loop timing changes.

#### Step 11.2: Wire event bus for runtime events

**Add event emissions** in modules (NOT for init — only for runtime cross-module communication):

| Event | Producer file | Consumer files |
|-------|--------------|----------------|
| `player:stats-changed` | `player/stats.js` after `recalculateStats()` | `ui/hud.js`, `combat/combat-engine.js` |
| `player:inventory-changed` | `player/inventory.js` | `ui/panels.js` |
| `player:save-requested` | `player/save-load.js` | `firebase/player-repo.js` |
| `combat:started` | `combat/combat-engine.js` | `map/markers.js`, `ui/hud.js` |
| `combat:ended` | `combat/combat-engine.js` | `player/stats.js`, `ui/hud.js`, `map/markers.js` |
| `map:position-updated` | `map/map-init.js` | `world/monsters.js`, `combat/arena.js` |
| `world:monsters-loaded` | `world/monsters.js` | `map/markers.js` |
| `auth:character-selected` | `auth/character-selection.js` | `player/game-state.js`, `core/app.js` |
| `ui:notify` | any module | `ui/notifications.js` |

**Important:** This step adds event bus ALONGSIDE existing direct calls. It does NOT
remove any existing imports or function calls yet. Dual-mode: old direct calls still work,
new bus listeners also fire.

**Verification:**
- All existing functionality works (direct calls still active)
- Bus events fire (verify via `bus.on('player:stats-changed', console.log)` in console)
- No duplicate side effects

**What can break:** Duplicate event handling if both old and new paths trigger. Careful to
avoid double-execution.

---

### Phase 12: HTML template decomposition

#### Step 12.1: Split `index.html` (1,120 lines -> module templates)

**Extract from `www/core/index.html`:**
- HUD template -> `www/ui/hud.html` (~120 lines)
- Panel templates -> `www/ui/panels.html` (~200 lines)
- Player panel -> `www/player/player-panel.html` (~150 lines)
- Combat screen -> `www/combat/combat.html` (~200 lines)
- Online players -> `www/ui/online-players.html` (~150 lines)

**Resulting `core/index.html`:** ~80 lines — `<head>`, CDN imports, `<div id="app">`,
module `<script>` tags.

**Update `core/ui-loader.js`** to load templates from new paths:
```js
const TEMPLATES = [
  '../ui/hud.html',
  '../ui/panels.html',
  '../ui/online-players.html',
  '../player/player-panel.html',
  '../combat/combat.html',
  '../combat/encounter.html',
  '../map/map.html',
  '../map/territory.html',
  '../world/world-info.html',
];
```

**Verification:**
- All UI elements render (HUD, panels, combat screen, player stats)
- Template injection completes before app.js init
- No missing DOM elements (check for `null` from `getElementById`)

**What can break:** Any DOM query that runs before template injection. This is high-risk.
Test EVERY panel, modal, and screen.

#### Step 12.2: Split `templates_map.html` (3,278 lines -> module templates)

**Extract from `www/map/templates_map.html`:**
- Map container, zoom, joystick -> `www/map/map.html` (~200 lines)
- Territory info panel -> `www/map/territory.html` (~150 lines)
- Encounter dialog -> `www/combat/encounter.html` (~200 lines)
- City/zone info -> `www/world/world-info.html` (~150 lines)

**Remaining `templates_map.html`:** Delete after all content is extracted.

**Verification:**
- Map container renders
- Territory info panel works
- Encounter dialog shows before combat
- Zone info displays

**What can break:** Map UI, encounter dialog, territory display. Every map-related
UI element must be tested.

---

### Phase 13: Shim cleanup and import path migration

> This phase removes all re-export shims created during Phases 1-12.
> Every external import is updated to point directly to the new module path.

#### Step 13.1: Update all imports to use `module/index.js` paths

**For each module**, find all files that import from shim paths and update:

```js
// Before (shim)
import { gameState } from '../core/gameState.js';

// After (direct)
import { gameState } from '../player/index.js';
```

**Order:** Process module by module, starting from leaf modules (shared, procedural)
up to core.

**Verification per module:** App works after updating each module's importers.

**What can break:** Any typo in import paths. This is tedious but low-risk if done
file-by-file with immediate testing.

#### Step 13.2: Delete all shim files

After Step 13.1, all shims are unused. Delete them:

- `www/core/gameState.js` (shim)
- `www/core/random.js` (shim)
- `www/core/h3-spatial.js` (shim)
- `www/core/h3-territory.js` (shim)
- `www/core/territory-math.js` (shim)
- `www/core/procedural-engine.js` (shim)
- `www/core/procedural-engine-v2.js` (shim)
- `www/core/procedural-world-renderer.js` (shim)
- `www/core/zone-engine.js` (shim)
- `www/gameplay/data.js` (shim)
- `www/gameplay/monsters.js` (shim)
- `www/gameplay/sync-engine.js` (shim)
- `www/gameplay/world-merge.js` (shim)
- `www/gameplay/world-cities-loader.js` (shim)
- `www/gameplay/world_cities.js` (shim)
- `www/gameplay/battle-logic.js` (shim)
- `www/gameplay/pvp.js` (shim)
- `www/gameplay/groups.js` (shim)
- `www/gameplay/combat.js` (shim)
- `www/gameplay/snapshot-recipe.js` (shim)
- `www/gameplay/snapshot-stats.js` (shim)
- `www/gameplay/zone-generator.js` (shim)
- `www/firebase/firebase-service.js` (shim)
- `www/firebase/snapshot-service.js` (shim)
- `www/auth-ui/ui-controller.js` (shim)
- `www/auth-ui/character-selection.js` (shim)
- `www/auth-ui/ui-loader.js` (shim)
- `www/map/procedural-map-ui.js` (shim)
- All maintenance/ shims

**Verification:** Full app test. No console errors about missing modules.

**What can break:** Any file that was missed in Step 13.1 and still imports from a shim.
Run `grep -rn "from.*gameplay/\|from.*auth-ui/\|from.*maintenance/" www/ --include="*.js"`
to find stragglers before deleting.

#### Step 13.3: Delete empty directories

**Delete:**
- `www/gameplay/` (all files moved to world/, combat/, procedural/, admin/)
- `www/auth-ui/` (renamed to auth/)
- `www/maintenance/` (merged into admin/)
- `www/components/` (moved into admin/components/)

**Verification:** No broken references. `ls www/` shows clean module structure.

---

### Phase 14: `window.*` global migration (game modules only)

> Admin modules keep their `window.*` pattern. Only game modules (core, player,
> combat, map, ui, world, procedural, auth, firebase) are migrated.

#### Step 14.1: Audit and categorize window.* globals

**Run audit:**
```bash
grep -rn "window\." www/{core,player,combat,map,ui,world,procedural,auth,firebase}/ \
  --include="*.js" | grep -E "window\.[a-zA-Z]+ ?="
```

Categorize each global:
- **A: Used in inline onclick** — must convert HTML to `data-action` + `addEventListener`
- **B: Used in other JS files** — must convert to event bus or module import
- **C: Used only by admin** — keep as window.* (admin is isolated)

#### Step 14.2: Convert inline onclick handlers to data-action pattern

For each HTML template in game modules:

```html
<!-- Before -->
<button onclick="openMenu('character')">Hero</button>

<!-- After -->
<button data-action="open-menu" data-target="character">Hero</button>
```

Register delegated event handlers in each module:

```js
// ui/panels.js
document.addEventListener('click', (e) => {
  const action = e.target.closest('[data-action]');
  if (!action) return;
  switch (action.dataset.action) {
    case 'open-menu': openMenu(action.dataset.target); break;
    // ...
  }
});
```

**Do this incrementally** — one template file at a time, testing after each.

**Verification per template:** All buttons/links still work. No "X is not a function" errors.

**What can break:** Any onclick handler that passes complex arguments or uses `this`.
These need manual conversion.

#### Step 14.3: Remove window.* assignments from game modules

After all onclick handlers are converted, remove `window.functionName = functionName`
assignments from game module files.

**Keep `bridge.js` as a shim** until this step is verified complete. Then delete `bridge.js`.

**Verification:**
- Full app flow works without bridge.js loaded
- No "X is not defined" console errors
- Admin pages still work (they keep their own window.* pattern)

**What can break:** Any overlooked inline handler or dynamic `window[fnName]()` call.

---

### Phase 15: Verification and Cleanup

#### Step 15.1: Run graphify update

```bash
graphify update .
```

Verify new graph:
- Cohesion improved (target: 0.3+ avg, from 0.04)
- No circular dependencies
- God nodes eliminated (no node with 30+ edges)
- Clean module boundaries visible in community structure

#### Step 15.2: Full manual test

Execute the verification checklist (see Section 4 below) in its entirety.

#### Step 15.3: Update project documentation

- Update `CLAUDE.md` — new module structure, updated file paths
- Update `README.md` — new project structure
- Update `docs/DEV-QUICK-REFERENCE.md` — new global functions, debugging recipes

#### Step 15.4: Update `firebase.json` if hosting paths changed

Check that `firebase.json` `hosting.public` still points to `www` and that
`rewrites` / `redirects` (if any) are updated for new file paths.

---

## 4. Per-Phase Verification Checklist

Execute after EVERY phase (not just at the end). If any check fails, STOP and fix
before proceeding to the next phase.

### Playwright Smoke Tests (Recommended)

Each migration phase should end with a **Playwright smoke test** of the critical paths
below. The project already has Playwright configured (MCP plugin + `.claude/rules/playwright-mcp.md`).

**Strategy:**
1. Before starting the refactor, create a baseline Playwright smoke script covering the
   Core Flow checklist below (login → character select → map → monster markers → HUD).
2. After each phase, run the smoke script. Any regression = stop and fix before proceeding.
3. For combat-related phases (Phase 6+), extend the script to cover PvE flow.
4. For admin-related phases (Phase 10+), add admin page load checks.

**Playwright rules for this project:**
- All scripts run in **headful mode** (`headless: false`)
- Browser is NOT closed after test (`await browser.close()` omitted)
- Subsequent checks reuse the **same browser tab**
- Scripts are saved to `/tmp/` (per `.claude/rules/playwright-mcp.md`)

**Minimum smoke test per phase:**
```js
// Navigate to app
await page.goto('http://localhost:5000');
// Wait for redirect to core/index.html and auth
await page.waitForSelector('#login-btn', { timeout: 10000 });
// After auth: verify map renders
await page.waitForSelector('#map', { timeout: 15000 });
// Verify HUD elements
await page.waitForSelector('#hud-hp');
await page.waitForSelector('#hud-mp');
// Verify no console errors
const errors = [];
page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
expect(errors).toHaveLength(0);
```

### Core Flow (mandatory every phase)

- [ ] **Boot:** Page loads without errors (`about:blank` -> `localhost:5000`)
- [ ] **Auth:** Login with Google account succeeds
- [ ] **Character:** Character selection screen shows characters
- [ ] **Character:** Select existing character loads correctly
- [ ] **Map:** Leaflet map renders with tile layer
- [ ] **GPS:** Player marker appears (real GPS or Berlin fallback)
- [ ] **Monsters:** Monster markers visible on map
- [ ] **HUD:** HP, MP, Gold, Level display correctly
- [ ] **Console:** Zero unexpected errors (`console.error` filter in DevTools)

### Combat (Phase 2+)

- [ ] **PvE:** Tap monster -> encounter dialog -> start combat -> resolve
- [ ] **Zones:** Zone selection (head/body/belt/legs) works
- [ ] **Victory:** Loot + XP awarded after win
- [ ] **Defeat:** Penalties applied after loss
- [ ] **Arena:** 50m boundary enforced

### Persistence (Phase 2+)

- [ ] **Save:** Make a change, wait 6s, verify Firestore write (Firebase console)
- [ ] **Load:** Refresh page -> all changes persist
- [ ] **XP:** BigInt XP displays correctly (no `[object Object]` or `NaN`)

### Multiplayer (Phase 2+)

- [ ] **Presence:** Other players visible on map (need 2 accounts or tabs)
- [ ] **RTDB:** Player position updates in real-time
- [ ] **Disconnect:** Close tab -> player disappears from map within 60s

### Admin (Phase 10+)

- [ ] **Admin panel:** `admin/admin.html` loads
- [ ] **Sub-pages:** Each gameplay_*.html loads correctly
- [ ] **CRUD:** Create/edit/delete a test template

---

## 5. Risk Assessment

| Risk | Impact | Likelihood | Mitigation |
|------|--------|------------|------------|
| `firebase-service.js` split breaks auth | Critical | Medium | Step 2.1-2.6: one extraction at a time with re-exports |
| Import path typo in shim | High | High | Automated grep verification after each step |
| `gameState.js` move breaks everything | Critical | Low | Shim at old path; move is just file + shim |
| HTML template split breaks DOM queries | High | Medium | Test every panel/modal after Step 12.1 |
| Event bus causes duplicate events | Medium | Medium | Phase 11 is additive only; remove old paths in Phase 14 |
| Admin pages break after move | Medium | High | Admin pages are isolated; test each individually |
| `window.*` removal breaks inline onclick | High | High | Phase 14 is last; bridge.js stays as safety net |
| BigInt XP corruption during save-load split | Critical | Low | Dedicated test: verify XP round-trip |

---

## 6. File Count Summary

| Category | Before | After |
|----------|--------|-------|
| Dead code files | 5 | 0 (deleted Phase 0) |
| Files > 500 lines | 19 | 0 (all split, data files exempt) |
| Shim files (temporary) | 0 | ~30 peak (Phase 3-12), 0 final (Phase 13) |
| Total JS files (game) | ~50 | ~65 (more files, each smaller) |
| Module directories | 7 (blurry) | 10 (strict boundaries) |
| `window.*` globals (game) | ~252 | 0 |
| `window.*` globals (admin) | ~90 | ~90 (kept intentionally) |

---

## 7. Estimated Effort

| Phase | Steps | Est. Hours | Risk |
|-------|-------|------------|------|
| Phase 0: Dead code | 1 | 0.5 | Trivial |
| Phase 1: Foundation | 2 | 2 | Low |
| Phase 2: firebase/ | 7 | 8 | HIGH |
| Phase 3: procedural/ | 3 | 3 | Medium |
| Phase 4: player/ | 4 | 4 | Medium |
| Phase 5: world/ | 3 | 4 | Medium |
| Phase 6: combat/ | 2 | 4 | Medium |
| Phase 7: map/ | 3 | 5 | HIGH |
| Phase 8: auth/ | 1 | 2 | Low |
| Phase 9: ui/ | 1 | 5 | HIGH |
| Phase 10: admin/ | 2 | 3 | Medium |
| Phase 11: app.js + bus | 2 | 4 | Medium |
| Phase 12: HTML templates | 2 | 5 | HIGH |
| Phase 13: Shim cleanup | 3 | 4 | Medium |
| Phase 14: window.* migration | 3 | 8 | HIGH |
| Phase 15: Verification | 4 | 3 | Low |
| **Total** | **43 steps** | **~65 hours** | |

---

## 8. Commit Convention

Every commit during this refactor follows:

```
refactor(<module>): <what changed>

- Files moved/created/split
- Shims added at old paths
- Verified: <checklist items passed>
```

Examples:
```
refactor(firebase): extract firebase-init.js from firebase-service.js
refactor(procedural): move h3-spatial, h3-territory, territory-math from core/
refactor(cleanup): delete 5 dead code files (1,279 lines)
refactor(shims): remove all re-export shims, update import paths
```

---

## 9. Abort Criteria

Stop the refactoring and reassess if any of these occur:

1. **Firebase reads spike** — SyncEngine caching broken, reads exceed 15 at startup
2. **Combat math changes** — Any change to `battle-logic.js` output (pure functions must be untouched)
3. **Save data corruption** — XP, inventory, or stats lost after save/load cycle
4. **3+ phases behind schedule** — Reassess scope, consider partial delivery
5. **Circular dependency detected** — Fix before proceeding; do not suppress

---

## 10. Definition of Done

The refactoring is complete when ALL of the following are true:

- [ ] 10 module directories exist with `index.js` files
- [ ] Zero files > 500 lines (excluding data files)
- [ ] Zero circular dependencies (`graphify` graph clean)
- [ ] Zero `window.*` globals in game modules
- [ ] `bridge.js` deleted
- [ ] All shim files deleted
- [ ] `gameplay/`, `auth-ui/`, `maintenance/`, `components/` directories deleted
- [ ] Full verification checklist passes
- [ ] `CLAUDE.md` updated with new structure
- [ ] `graphify update .` shows improved cohesion metrics
- [ ] Firestore read count at startup unchanged (~15)
- [ ] All admin pages functional
