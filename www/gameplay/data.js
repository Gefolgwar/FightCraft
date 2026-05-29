// Shim — re-exports from world/ module for backward compatibility.
// New code should import from '../world/index.js' directly.
export {
  MONSTER_TYPES,
  MONSTER_LIBRARY,
  AFFIXES,
  ITEMS_DB,
  CITY_ANCHORS,
  GRID_SETTINGS,
  MAX_MONSTERS_PER_CITY,
} from '../world/data.js';
