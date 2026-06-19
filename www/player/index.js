export {
    gameState,
    setGameState,
    updatePlayer,
    staticMonsters,
    setStaticMonsters,
    getStaticMonsters,
    STATIC_MONSTER_KEY,
} from './game-state.js';

export { recalculateStats, addXP } from './stats.js';

export {
    updateEquipment,
    addToInventory,
    removeFromInventory,
    equipItem,
    unequipItem,
} from './inventory.js';

export {
    saveGame,
    loadGame,
    initSaveSystem,
    restoreBigInts,
    triggerSave,
} from './save-load.js';
