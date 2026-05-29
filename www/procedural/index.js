// procedural/ module public API

export {
  H3_RES_ENTITY, H3_RES_CITADEL, H3_RES_CLUSTER, H3_RES_DISCOVERY,
  ensureH3Loaded, latLngToH3, h3ToLatLng, h3ToBoundary,
  getViewportCells, getCellsInRadius, getNeighborCells, adaptiveResolution
} from './h3-spatial.js';

export {
  H3_RES_TERRITORY, H3_RES_TERRITORY_COARSE,
  citadelColor, computeH3Territory, computeH3TerritoryFromCitadels,
  getCitadelCells, getOwnerH3, computeH3Boundaries,
  getZoneCount, logTerritoryStats
} from './h3-territory.js';

export {
  haversineMeters, effectiveDistance, getOwner, getNearestCitadels,
  findBoundaryPoint, moveAlongBearing, estimateTerritoryBoundary, isContested
} from './territory-math.js';

export {
  getWorldSeed as getWorldSeedV1, getBiomeForCell,
  generateMonstersForCell, getMonstersForViewport, getMonsterById
} from './procedural-engine.js';

export {
  mulberry32, getWorldSeed, combineSeed, pickWeightedTemplate,
  calculateCityObjectCount, distributeObjectsAcrossCells,
  findCityForCell, clearCellCityCache,
  generateObjectsForCell, getObjectsForViewport, getObjectById
} from './procedural-engine-v2.js';

export { generateCitadelsForCity } from './procedural-v2-citadels.js';

export {
  getTypesForZoom, getResolutionForZoom, generateAllCitadels,
  invalidateCitadelCache, estimateCityTotalCells,
  generateViewportObjects, getViewportKey,
  generateZoneGeoJSON, filterCitadelsInBounds
} from './procedural-world-renderer.js';

export {
  getCellsInBoundary, filterCitadelsInBoundary, generateCitadelsInBoundary,
  assignCellsToZones, generateZonesForCity, zonesToGeoJSON,
  loadBoundaries, getCityBoundary
} from './zone-engine.js';

export {
  MONSTERS_PER_ZONE, createRNG, hashSeed,
  citadelCountFromPopulation, computeBBox, farthestPointSampling,
  placeCitadels, distributePointsInZone, assignTemplates, generateCity
} from './zone-generator.js';
