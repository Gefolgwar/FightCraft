# Phase 5: Create `www/world/` Module

**Issue:** #42
**Branch:** `dev`
**Commit:** `1de07c0`
**Date:** 2026-05-29

## Summary

Moved world-related files from `gameplay/` and `firebase/` into a cohesive `www/world/` domain module. Backward-compatible shims at all old paths ensure zero breakage for existing importers.

## Files Moved

| Original Path | New Path | Lines | Notes |
|---|---|---|---|
| `gameplay/data.js` | `world/data.js` | 450 | MONSTER_LIBRARY, ITEMS_DB, CITY_ANCHORS, etc. |
| `gameplay/monsters.js` | `world/monsters.js` | 350 | Monster generation + procedural engine |
| `gameplay/world-merge.js` | `world/world-merge.js` | 43 | mergeProceduralAndManual |
| `gameplay/world-cities-loader.js` | `world/world-cities-loader.js` | 91 | Lazy JSON loader with Proxy |
| `gameplay/world_cities.js` | `world/world_cities.js` | 35538 | Static WORLD_CITIES data |
| `gameplay/zone-generator.js` | `world/zone-generator.js` | 5 | Re-export shim from procedural/ |
| `gameplay/sync-engine.js` | `world/sync-engine.js` | 1022 | IndexedDB caching layer |
| `firebase/snapshot-service.js` | `world/snapshot-service.js` | 669 | Split: CRUD + chunks |
| *(new)* | `world/snapshot-activation.js` | 470 | Split: activate/deactivate/cleanup |
| `gameplay/snapshot-recipe.js` | `world/snapshot-recipe.js` | 561 | Recipe CRUD + validation |
| `gameplay/snapshot-stats.js` | `world/snapshot-stats.js` | 62 | computeSnapshotStats |
| `gameplay/world_cities.json` | `world/world_cities.json` | - | JSON data |
| `gameplay/world_cities_boundaries.json` | `world/world_cities_boundaries.json` | - | JSON data |
| `gameplay/world_cities_pois.json` | `world/world_cities_pois.json` | - | JSON data |

## File Split: snapshot-service.js (1109 -> 669 + 470)

Original `firebase/snapshot-service.js` (1109 lines) split into:
- **`snapshot-service.js`** (669 lines) -- constants, split algorithm, save/load chunked snapshots, zone chunks, `commitBatchesWithLimit`
- **`snapshot-activation.js`** (470 lines) -- `activateSnapshot`, `deactivatePreviousSnapshot`, `writeObjectsToSpawnedObjects`, `cleanupOldSnapshotObjects`

## Files NOT Split (Documented Reasons)

| File | Lines | Reason |
|---|---|---|
| `sync-engine.js` | 1022 | Single object literal (`SyncEngine = {...}`); methods use `this.db` and call each other via `this.*`. Splitting would require class refactoring. |
| `snapshot-recipe.js` | 561 | All CRUD + pure layer helpers. No UI/DOM code to split off. No clean boundary. |
| `snapshot-service.js` | 669 | Already split from 1109. Remaining code is tightly coupled constants + CRUD. |

## Shims Created (10 files)

| Shim Path | Re-exports From |
|---|---|
| `gameplay/data.js` | `world/data.js` |
| `gameplay/monsters.js` | `world/monsters.js` |
| `gameplay/world-merge.js` | `world/world-merge.js` |
| `gameplay/world-cities-loader.js` | `world/world-cities-loader.js` |
| `gameplay/world_cities.js` | `world/world_cities.js` |
| `gameplay/zone-generator.js` | `world/zone-generator.js` |
| `gameplay/sync-engine.js` | `world/sync-engine.js` |
| `gameplay/snapshot-recipe.js` | `world/snapshot-recipe.js` |
| `gameplay/snapshot-stats.js` | `world/snapshot-stats.js` |
| `firebase/snapshot-service.js` | `world/snapshot-service.js` + `world/snapshot-activation.js` |

## Barrel Export

`www/world/index.js` re-exports the full public API (103 lines, 60+ named exports).

Note: `WORLD_CITIES` from `world_cities.js` (static data) is exported; the lazy Proxy from `world-cities-loader.js` is not barrel-exported to avoid name conflict. Import `world-cities-loader.js` directly if the lazy Proxy is needed.

## Verification

- All 15 external importers verified working through shims
- No import path modifications in any consuming module
- No business logic changes
