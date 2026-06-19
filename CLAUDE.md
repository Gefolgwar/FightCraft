# CLAUDE.md

This file is the short operating guide for AI coding assistants in FightCraft.
Use `graphify-out/` for architecture discovery instead of duplicating maps here.

## Quick Facts

- **App:** geolocation RPG, bundler-free HTML5/ES modules, Firebase backend, Capacitor Android wrapper.
- **Runtime entry:** `www/index.html` redirects to `www/core/index.html`; `www/core/app.js` starts the app.
- **Hosting root:** `www/`.
- **Firebase project:** `fight-craft-3c3f0`.
- **Live app:** https://fight-craft-3c3f0.web.app
- **Android package:** `com.fightcraft.game`.
- **Language:** docs and agent-facing files should be English.

## Commands

```bash
npm install
npm test
npm run test:watch
npx firebase serve --only hosting --port 5000
npx firebase deploy --only hosting
npx cap sync android
npx cap open android
npm run android:build
npm run android:release
```

There is no frontend build step. JavaScript in `www/` is served directly as ES modules.

## Source of Truth

- Use `graphify-out/GRAPH_REPORT.md`, `graphify query`, `graphify path`, and `graphify explain` for architecture, dependencies, module relationships, god nodes, and cross-file reasoning.
- Use `README.md` for project overview.
- Use `docs/PRD.md` for product requirements.
- Use `docs/SRC.md` for deeper technical specification.
- Use `docs/DEV-QUICK-REFERENCE.md` for manual browser/debug recipes.

Before codebase questions or source exploration, read `graphify-out/GRAPH_REPORT.md` first. If `graphify-out/wiki/index.md` exists, prefer the wiki over raw file browsing.

After source-code changes, run:

```bash
graphify update .
```

## Non-Negotiables

1. **No bundler.** Do not add Vite/Webpack/Rollup/esbuild/import-map build flows for `www/`.
2. **No stray root files.** Put reports in `docs/reports/`, tasks in `docs/tasks/`, proposals in `docs/proposals/`, patches in `scripts/patches/`, tests in `scripts/tests/`, diagnostics in `scripts/diagnostics/`.
3. **Keep changes surgical.** Touch only files required by the request; do not opportunistically refactor adjacent code.
4. **Prefer delegated UI handlers.** Use `data-action` handlers over inline `onclick`; do not add new `window.*` globals unless maintaining legacy/admin code that already requires them.
5. **XP is BigInt.** Keep XP arithmetic as BigInt and serialize XP to strings for Firestore.
6. **Position is RTDB, not Firestore.** Avoid Firestore writes for live GPS updates.
7. **Pre-generated world data only.** Do not add client-side Overpass/OSM fetching; use existing generated world data and generator scripts.
8. **Security Rules live in `firebase/`.** Keep `firebase/firestore.rules`, `firebase/database.rules.json`, and `firebase/storage.rules` as the only rules sources.

## Testing & Verification

- Vitest tests live under `scripts/tests/vitest/` and run through `npm test`.
- Development tasks require verification. Prefer test-first for logic changes.
- UI/browser checks should use visible browser automation (`headless: false`) and leave the browser open unless the user asks otherwise.
- When Firebase Rules change, validate rules before deploy and run the security-linting procedure from `.claude/rules/security-linting.md`.
- Report exactly what was run and whether it passed, failed, or was skipped.

## Firebase Guardrails

- Never write `allow read, write: if true`.
- Prefer custom claim admin checks: `request.auth.token.admin == true`.
- Preserve protected user fields: users cannot self-modify `role` or `uid`.
- Preserve the `spawned_objects` player update restriction: only `defeatedAt` may be changed by normal users.
- Keep deny-all fallback rules last.
- Known risk areas remain RTDB ownership validation, GPS range/spoof checks, and client-side combat authority.

## AI Workflow

- State assumptions when requirements are unclear.
- Use the specialized agents when a task benefits from codebase search, implementation, security review, performance review, or game-logic review.
- For multi-step work, keep a short task list and verify each step.
- Do not hide uncertainty or failed checks.

## Project-Specific Tooling

- `.ai_shared/` contains shared AI/DOE directives and validation scripts. It is intentional project tooling.
- `skills-lock.json` pins Claude skills such as `h3-js`.
- `graphify-out/` is the project knowledge graph output; cache files inside it are regenerable.

*Last updated: 2026-06-19*
