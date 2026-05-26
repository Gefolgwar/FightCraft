// Game configuration constants extracted from across the codebase.
// Single source of truth — import from shared/constants.js instead of inlining.

// --- Save system ---
export const SAVE_DEBOUNCE_MS = 5000;

// --- Game loops ---
export const REGEN_INTERVAL_MS = 1000;

// --- Combat ---
export const ARENA_RADIUS_M = 50;
export const DEFEATED_COOLDOWN_MS = 30 * 60 * 1000;
export const FLEE_GOLD_LOSS_FRACTION = 0.3;
export const FLEE_XP_LOSS_FRACTION = 0.05;
export const DEFAULT_HIT_CHANCE = 80;
export const DEFAULT_CRIT_CHANCE = 5;

// --- Map ---
export const POSITION_SYNC_THROTTLE_MS = 2000;
export const TERRITORY_UPDATE_THROTTLE_MS = 3000;
export const MAX_RENDER_DIST_KM = 5;
export const EARTH_RADIUS_M = 6371000;

// --- GPS fallback (Berlin) ---
export const DEFAULT_LAT = 52.484512;
export const DEFAULT_LNG = 13.449876;
