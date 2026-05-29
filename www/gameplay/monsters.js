// Shim — re-exports from world/ module for backward compatibility.
// New code should import from '../world/index.js' directly.
export {
  buildStaticMonsters,
  saveStaticMonsters,
  loadStaticMonsters,
  initProceduralEngine,
  getProceduralMonsters,
  lookupProceduralMonster,
  isProceduralMonster,
} from '../world/monsters.js';
