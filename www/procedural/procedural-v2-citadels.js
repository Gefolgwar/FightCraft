// ==================== PROCEDURAL V2: CITADELS ====================
// Extracted from procedural-engine-v2.js (Phase 3 split).
// Handles city-level citadel placement via H3 grid.

import {
  h3ToLatLng,
  getCellsInRadius,
  H3_RES_CITADEL,
} from "./h3-spatial.js";

import {
  mulberry32,
  getWorldSeed,
  combineSeed,
  pickWeightedTemplate,
  calculateCityObjectCount,
} from "./procedural-engine-v2.js";

/** Prime multiplier spacing sub-seeds apart for per-object determinism. */
const SUB_SEED_PRIME = 7919;

/**
 * Generate citadels for a city. Uses H3_RES_CITADEL (resolution 7, ~1.2 km edge, ~5 km2 zones).
 *
 * Count = max(1, round(city.population / recipe.densityRatios.citadel))
 * Candidate cells are gathered via getCellsInRadius around the city center,
 * shuffled deterministically, and the first `count` cells are selected.
 * Citadels sit exactly at H3 cell centres (no jitter).
 *
 * Radius scales with population to match real city sizes:
 *   Berlin (3.7M) -> ~19 km, Tokyo (13.5M) -> ~37 km, City 100k -> ~3 km
 *
 * @param {Object} city - { id, name, lat, lng, population }
 * @param {Object} recipe - Recipe config
 * @returns {Array<Object>} Citadel objects
 */
export function generateCitadelsForCity(city, recipe) {
  if (!city || !city.population || city.population <= 0) return [];

  const count = calculateCityObjectCount(city, recipe, "citadel");
  if (count <= 0) return [];

  // City-level seed: recipe seed mixed with the city's identity
  const cityHash = getWorldSeed(city.id || city.name || "city");
  const citySeed = combineSeed(recipe.seed || 0, cityHash);
  const rng = mulberry32(citySeed);

  // Gather candidate cells at citadel resolution.
  // Radius scales with population to match real city footprints.
  // Berlin (3.7M) -> 19 km, Tokyo (13.5M) -> 37 km, City 100k -> 3.2 km
  const radiusKm = Math.max(
    2,
    Math.min(40, Math.sqrt(city.population / 10000)),
  );
  const candidateCells = getCellsInRadius(
    city.lat,
    city.lng,
    radiusKm,
    H3_RES_CITADEL,
  );

  if (candidateCells.length === 0) return [];

  // Fisher-Yates shuffle (deterministic via seeded RNG)
  const shuffled = [...candidateCells];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  const selected = shuffled.slice(0, Math.min(count, shuffled.length));

  // Optional citadels layer in recipe (forward-compatible)
  const citadelTemplates = recipe.layers?.citadels?.templates;

  return selected.map((h3Index, i) => {
    const center = h3ToLatLng(h3Index);
    const localRng = mulberry32(combineSeed(citySeed, i * SUB_SEED_PRIME));
    const template = pickWeightedTemplate(citadelTemplates, localRng);

    return {
      id: `proc_citadel_${h3Index}_${i}`,
      type: "citadel",
      templateId: template?.templateId ?? "citadel_default",
      h3Index,
      localIndex: i,
      lat: center.lat,
      lng: center.lng,
      procedural: true,
      cityId: city.id ?? null,
      cityName: city.name ?? null,
      seed: recipe.seed,
    };
  });
}
