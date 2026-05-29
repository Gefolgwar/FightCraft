// Shim — re-exports from world/ module for backward compatibility.
// New code should import from '../world/index.js' directly.
//
// The original file was split into snapshot-service.js (CRUD + chunks)
// and snapshot-activation.js (activate/deactivate/cleanup).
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
} from '../world/snapshot-service.js';
export {
  activateSnapshot,
  cleanupOldSnapshotObjects,
} from '../world/snapshot-activation.js';
