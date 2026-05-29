// Shim — re-exports from player/ module for backward compatibility.
// New code should import from '../player/index.js' directly.
export {
    gameState,
    setGameState,
    updatePlayer,
    staticMonsters,
    setStaticMonsters,
    getStaticMonsters,
    STATIC_MONSTER_KEY,
} from '../player/game-state.js';

export { recalculateStats } from '../player/stats.js';

export {
    updateEquipment,
    addToInventory,
    removeFromInventory,
} from '../player/inventory.js';
