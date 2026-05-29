// Shim — re-exports from world/ module for backward compatibility.
// New code should import from '../world/index.js' directly.
export {
  loadWorldCities,
  getWorldCities,
  WORLD_CITIES,
} from '../world/world-cities-loader.js';
