## Summary

Follow-up from #51 final verification. After the Phase 15 verification pass and `graphify update .`, graphify still reports god nodes with degree >= 30. This blocks #51's acceptance criteria for "No god nodes remain" / "No oversized dependency nodes with 30+ edges".

## Current evidence

Latest `graphify update .` result:

- Graph: 4385 nodes / 7614 edges / 443 communities
- `graphify-out/GRAPH_REPORT.md` still reports high-degree core nodes:
  - `trackUsage()` — 41 edges
  - `updateHUD()` — 41 edges
  - `recalculateStats()` — 38 edges
  - `gameState` — 37 edges

## Scope

Reduce god-node degrees by splitting responsibilities and removing unnecessary barrel/cross-module coupling, without changing runtime behavior.

Likely targets:

- `trackUsage()` / Firebase monitoring coupling
- `updateHUD()` event/render responsibilities
- `recalculateStats()` stats calculation vs UI/map side effects
- broad `gameState` consumers

## Acceptance criteria

- [ ] Run `graphify update .` after changes.
- [ ] `graphify-out/GRAPH_REPORT.md` no longer reports nodes with degree >= 30.
- [ ] `npm test` passes.
- [ ] No behavior changes to save debounce, BigInt XP, HUD rendering, Firebase usage tracking, or map interaction radius.
- [ ] Any new module boundaries are reflected in docs if relevant.
