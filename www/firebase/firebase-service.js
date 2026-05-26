// firebase-service.js — Thin re-export shell (backward compatibility)
// Original 3,944-line monolith decomposed into 6 focused files.
// New code should import from the specific file or from './index.js'.
// This shim will be removed in Phase 13 (re-export cleanup).

export * from './firebase-init.js';
export * from './auth-service.js';
export * from './player-repo.js';
export * from './combat-repo.js';
export * from './world-repo.js';
export * from './rtdb-service.js';
