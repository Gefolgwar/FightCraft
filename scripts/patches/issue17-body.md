## Summary

Follow-up from #51 final verification. After the Phase 15 verification pass and `graphify update .`, graphify still reports import cycles. This blocks #51's acceptance criteria for "Dependency graph has no cycles".

## Current evidence

Latest `graphify update .` result:

- Graph: 4385 nodes / 7614 edges / 443 communities
- `graphify-out/GRAPH_REPORT.md` still reports cycles including game-side cycles:
  - `www/core/app.js -> www/map/index.js -> www/map/poi-income.js -> www/core/app.js`
  - `www/core/app.js -> www/map/index.js -> www/map/poi-render.js -> www/core/app.js`
  - `www/map/fog.js -> www/player/index.js -> www/player/stats.js -> www/map/index.js -> www/map/fog.js`
  - `www/firebase/index.js -> www/firebase/rtdb-service.js -> www/map/index.js -> www/map/map-init.js -> www/firebase/index.js`
  - `www/map/index.js -> www/map/map-init.js -> www/player/index.js -> www/player/stats.js -> www/map/index.js`
  - `www/map/index.js -> www/map/map-init.js -> www/world/index.js -> www/world/monsters.js -> www/map/index.js`
  - `www/combat/combat-engine.js -> www/map/index.js -> www/map/monster-markers.js -> www/combat/index.js -> www/combat/combat-engine.js`
  - `www/combat/combat-resolution.js -> www/map/index.js -> www/map/monster-markers.js -> www/combat/index.js -> www/combat/combat-resolution.js`

Android asset cycles are also reported, but should be classified separately as generated/stale asset output unless the Android asset source is still canonical.

## Scope

Break cycles by moving side-effect callbacks behind the event bus or narrower submodule imports, and avoid importing broad barrels where a leaf module import is sufficient.

Likely targets:

- `core/app.js` <-> `map/index.js` <-> POI modules
- `player/stats.js` <-> `map/index.js` / fog/radius side effects
- `firebase/index.js` <-> `rtdb-service.js` <-> map init
- `combat/*` <-> map monster marker imports

## Acceptance criteria

- [ ] Run `graphify update .` after changes.
- [ ] `graphify-out/GRAPH_REPORT.md` reports no import cycles for runtime `www/` modules.
- [ ] Generated Android asset cycles are either removed by regenerating assets or documented/excluded from acceptance if non-canonical.
- [ ] `npm test` passes.
- [ ] No behavior changes to startup order, combat reconnect, PvP/group RTDB sync, map rendering, or POI interactions.
