// World Module — barrel re-export
// Canonical import point for all world-related functionality.
//
// Usage: import { SyncEngine, MONSTER_LIBRARY, ... } from '../world/index.js';

// --- Static game data ---
export {
  MONSTER_TYPES,
  MONSTER_LIBRARY,
  AFFIXES,
  ITEMS_DB,
  CITY_ANCHORS,
  GRID_SETTINGS,
  MAX_MONSTERS_PER_CITY,
} from './data.js';

// --- Monster generation & procedural engine ---
export {
  buildStaticMonsters,
  saveStaticMonsters,
  loadStaticMonsters,
  initProceduralEngine,
  getProceduralMonsters,
  lookupProceduralMonster,
  isProceduralMonster,
} from './monsters.js';

// --- World merge (procedural + manual) ---
export { mergeProceduralAndManual } from './world-merge.js';

// --- World cities data ---
export { WORLD_CITIES } from './world_cities.js';

// --- World cities loader (lazy loading) ---
// Note: WORLD_CITIES proxy not re-exported here to avoid name conflict
// with the static export above. Import from './world-cities-loader.js' directly
// if you need the lazy-loading proxy.
export { loadWorldCities, getWorldCities } from './world-cities-loader.js';

// --- Zone generator (re-export from procedural/) ---
export {
  MONSTERS_PER_ZONE,
  createRNG,
  hashSeed,
  citadelCountFromPopulation,
  computeBBox,
  farthestPointSampling,
  placeCitadels,
  distributePointsInZone,
  assignTemplates,
  generateCity,
} from './zone-generator.js';

// --- Sync engine (IndexedDB caching for Firestore) ---
export { SyncEngine, clientGeneratedZones } from './sync-engine.js';

// --- Snapshot service (chunked architecture v3) ---
export {
  CHUNK_SIZE_LIMIT,
  DOCUMENT_OVERHEAD,
  BATCH_OP_LIMIT,
  ACTIVATION_CONCURRENCY,
  SNAPSHOT_VERSION,
  PACKING_PRIORITY,
  SKELETON_TYPES,
  OVERFLOW_TYPES,
  GENERATION_RATIOS,
  calculateCityCounts,
  splitCityIntoChunks,
  saveChunkedSnapshot,
  loadChunkedSnapshot,
  loadCityChunks,
  saveZoneChunks,
  loadZoneChunks,
  commitBatchesWithLimit,
} from './snapshot-service.js';

// --- Snapshot activation ---
export {
  activateSnapshot,
  cleanupOldSnapshotObjects,
} from './snapshot-activation.js';

// --- Snapshot recipes ---
export {
  DEFAULT_DENSITY_RATIOS,
  DEFAULT_H3_RESOLUTION,
  validateRecipe,
  createRecipe,
  loadRecipe,
  loadActiveRecipe,
  updateRecipe,
  activateRecipe,
  deactivateRecipe,
  listRecipes,
  duplicateRecipe,
  addTemplateToLayer,
  removeTemplateFromLayer,
  updateTemplateWeight,
} from './snapshot-recipe.js';

// --- Snapshot stats ---
export { computeSnapshotStats } from './snapshot-stats.js';
