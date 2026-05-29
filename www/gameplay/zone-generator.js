// Shim — re-exports from world/ module for backward compatibility.
// New code should import from '../world/index.js' directly.
export {
  MONSTERS_PER_ZONE, createRNG, hashSeed,
  citadelCountFromPopulation, computeBBox, farthestPointSampling,
  placeCitadels, distributePointsInZone, assignTemplates, generateCity,
} from '../world/zone-generator.js';
