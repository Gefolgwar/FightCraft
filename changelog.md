## [Unreleased] - Slim app.js + Wire Event Bus (Phase 11 / Issue #47)
### Added
- **init-helpers.js**: Extracted shared init logic from `app.js` into `www/core/init-helpers.js` — consolidates duplicated code between `init()` and `startGameWithCharacter()` into reusable helpers: `restorePlayerDefaults()`, `loadAndRenderWorld()`, `initSubscriptionsAndSubsystems()`, `syncSettingsUI()`, `finalizeStartup()`, `createProgressUpdater()`.
- **Event Bus Wiring**: All 9 runtime events are now emitted from their producer modules alongside existing direct calls (additive, no replacements):
  - `player:stats-changed` — `player/stats.js`
  - `player:inventory-changed` — `player/inventory.js`
  - `player:save-requested` — `player/save-load.js`
  - `combat:started` — `combat/combat-engine.js`
  - `combat:ended` — `combat/combat-resolution.js`
  - `map:position-updated` — `map/player-controls.js`
  - `world:monsters-loaded` — `world/monsters.js`
  - `auth:character-selected` — `auth/character-selection.js`
  - `ui:notify` — `ui/notifications.js`
- **Tests**: Added `event-bus.test.js` (19 tests covering core API + all 9 event round-trips) and `game-loops.test.js` (12 tests covering regen, world sync, loop start/stop).

### Changed
- **app.js slimmed from 503 to 237 lines** — now a pure init orchestrator. Duplicated BigInt restoration, settings sync, world loading, RTDB subscriptions, and combat reconnection logic moved to `init-helpers.js`.
- **Combat reconnection** consolidated into `initSubscriptionsAndSubsystems()` so both `init()` and `startGameWithCharacter()` paths get reconnection support.
- **vitest downgraded to 3.x** for Node.js 18 compatibility (4.x requires Node 20.12+).

## [Unreleased] - HTML Template Decomposition (Phase 12 / Issue #48)
### Added
- **Modular Game Templates**: Split monolithic `www/core/index.html` (1,121 lines) into 5 separate, modular HTML fragments under their respective folders:
  - `www/ui/hud.html` (HUD, menu bars, buttons, system log, system console, speed control, joystick)
  - `www/ui/panels.html` (Quests, Settings, Statistics Panels)
  - `www/ui/online-players.html` (Online players FAB, list panel, group HUD)
  - `www/player/player-panel.html` (Character stats, equipment & inventory grids, item details modal)
  - `www/combat/combat.html` (Encounter dialog, player VS enemy combat arena, victory/draw/defeat screens)
- **Dynamic Template Loader**: Rewrote `www/core/ui-loader.js` to sequentially fetch and inject the modular template fragments into `#game-container` and `body` targets, including special insertion hooks for the character selection screen and multiplayer panels.

### Changed
- **Thin Entry Shell**: Stripped `www/core/index.html` down to ~80 lines, leaving only main page setup, Leaflet/Tailwind CSS/JS imports, game container roots, and startup scripts.
- **Defensive UI Fetching**: Refactored `loadCharacterSelectionUI()` inside `www/auth/character-selection.js` to check if UI elements already exist in the DOM before executing duplicate fetches.

### N/A
- **templates_map.html deletion**: Retained `www/map/templates_map.html` as-is, since audit revealed it is a standalone admin page (World Templates Viewer) rather than a template repository for game injection.

## [Unreleased] - Seed + Overrides Architecture & Admin UI Fixes (Issue #11)
### Added
- **Seed + Overrides Architecture**: Hybrid world generation merging procedural Base World (Seed) with Database Overrides (Manual placements) via `world-merge.js`.
- **Entity Control Centers**: Refactored admin pages (`gameplay_monsters.html`, `gameplay_shops.html`, `gameplay_castles.html`, `gameplay_vaults.html`) into unified control centers featuring 4 tabs: Snapshot Gen, Procedural Rules, Manual Placement, and Statistics.
- **Viewport Stats**: Restored the real-time Viewport Stats block to the `templates_map.html` left sidebar to monitor active object counts and dynamic LOD seamlessly.
- **Snapshot Metadata**: Introduced `snapshot-stats.js` to efficiently pre-calculate entity statistics and embed them as lightweight metadata in Firestore snapshot documents.

### Fixed
- Wired Seed+Overrides engine correctly into the client boot sequence in `app.js`.
- Snapshot saving logic updated in `firebase-service.js` to use `computeSnapshotStats` and bypass 1MB document limits.
- Resolved module import errors in the `vitest` testing suite, successfully passing all 17 test cases for `world-merge` and `snapshot-stats`.

