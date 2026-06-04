// combat/ module barrel — public API re-exports

// Combat engine — core lifecycle
export {
    startCombat,
    startGroupCombat,
    joinUnifiedCombat,
    distributeDamage
} from './combat-engine.js';

// Combat actions — attack execution, zone selection, pre-combat
export {
    showPreCombatDialog,
    processFleePenalty,
    selectAttackZone,
    selectDefense,
    executeAttack
} from './combat.js';

// Combat resolution — victory, defeat, flee, arena, cleanup
export {
    victory,
    defeat,
    fleeCombat,
    ensureVictoryIfDead,
    closeVictory,
    closeDefeat,
    pvpDraw,
    closeDraw,
    setMonsterInactive,
    _cleanupCombatState,
    arenaDefeat,
    checkArenaBoundary
} from './combat-resolution.js';

// PvP combat execution
export { startPvPCombat } from './combat-pvp.js';

// Combat UI rendering
export {
    updateCombatUI,
    updateCombatPlayerEquipment,
    updateCombatEnemyEquipment
} from './combat-ui.js';

// Battle logic — pure combat math
export { BattleLogic } from './battle-logic.js';

// PvP matchmaking & leaderboards
export {
    initPvP,
    switchStatsTab,
    loadLeaderboard,
    onBattleAction,
    showPlayerInteractionMenu
} from './pvp.js';

// Group/party system
export {
    initGroups,
    cleanupGroups,
    createGroup,
    invitePlayerToGroup,
    acceptGroupInvite,
    leaveGroup,
    disbandGroup,
    declineGroupInvite,
    checkGroupProximity,
    updateGroupHUD
} from './groups.js';
