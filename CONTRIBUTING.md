# Contributing to FightCraft

Welcome to **FightCraft** — a geolocation RPG built as a bundler-free HTML5 app with Firebase and Capacitor Android.

> **TL;DR:** keep changes small, write/adjust tests, do not add a bundler, use BigInt for XP, and run `npm test` before pushing.

## Quick Setup

```bash
npm install
npm test
npx firebase serve --only hosting --port 5000
```

Useful scripts:

```bash
npm run test:watch
npm run test:coverage
npm run android:build
npm run android:release
```

## Core Rules

1. **No bundler.** Files in `www/` are served directly as ES modules. Do not add Vite/Webpack/Rollup/esbuild or a frontend build pipeline.
2. **No stray root files.** Put new files in the right folder:
   - reports/analysis → `docs/reports/`
   - tasks → `docs/tasks/`
   - proposals/RFCs → `docs/proposals/`
   - patches/fix scripts → `scripts/patches/`
   - tests → `scripts/tests/`
   - diagnostics → `scripts/diagnostics/`
3. **XP uses BigInt.** Never use plain `Number` arithmetic for XP. Serialize BigInt values to strings before Firestore writes.
4. **Keep writes cheap.** Live player position belongs in RTDB, not Firestore.
5. **Do not trust the client.** Critical validation belongs in Firebase Security Rules.
6. **Prefer delegated UI actions.** Use `data-action` handlers instead of adding new inline handlers or new `window.*` globals.
7. **Use generated world data.** Do not add client-side Overpass/OSM fetching to gameplay loops.

## Project Navigation

Use these as source-of-truth references instead of duplicating architecture in this file:

- `README.md` — overview and local run basics.
- `CLAUDE.md` — AI assistant operating rules.
- `docs/PRD.md` — product requirements.
- `docs/SRC.md` — technical specification.
- `docs/DEV-QUICK-REFERENCE.md` — browser/debug recipes.
- `graphify-out/GRAPH_REPORT.md` and `graphify query` — current architecture map and cross-file relationships.

## Testing Expectations

- Run all tests with `npm test`.
- Add or update tests for game logic, data transformations, Firebase rules behavior, and UI actions with meaningful state changes.
- Prefer test-first fixes for bugs: reproduce the failure, implement the fix, then prove the test passes.
- For UI/browser changes, verify manually or with visible browser automation where practical.
- If you cannot run a relevant check, say why in the PR.

## Firebase Rules

Rules live in `firebase/`:

- `firebase/firestore.rules`
- `firebase/database.rules.json`
- `firebase/storage.rules`

When changing rules:

1. Validate syntax.
2. Check for permissive reads/writes and missing validation.
3. Preserve protected fields such as `role` and `uid`.
4. Preserve deny-all fallbacks.
5. Deploy only after review.

Never add temporary `allow read, write: if true` rules.

## Pull Request Checklist

Before opening or updating a PR:

- [ ] The change is scoped to the request.
- [ ] No unrelated refactors or formatting churn.
- [ ] No new root-level scratch files.
- [ ] Tests were added/updated where needed.
- [ ] `npm test` was run, or skipped with a reason.
- [ ] Firebase Rules were validated if changed.
- [ ] `graphify update .` was run after source-code changes when practical.

## AI Assistant Prompting

When using an AI coding assistant, include the relevant constraints:

```text
FightCraft constraints:
- Bundler-free ES modules in www/; do not add a build pipeline.
- XP uses BigInt and serializes to strings in Firestore.
- Put tests under scripts/tests/ and diagnostics under scripts/diagnostics/.
- Prefer data-action handlers; avoid new window.* globals.
- Read graphify-out/GRAPH_REPORT.md before architecture/source exploration.
- Keep changes surgical and verify with npm test where relevant.
```

*Last updated: 2026-06-19*
