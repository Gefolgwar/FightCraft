// Re-export shim -- combat module moved to www/combat/
// This file maintains backward compatibility for existing import paths.

export { startCombat, startGroupCombat, joinUnifiedCombat, distributeDamage } from '../combat/combat-engine.js';
export { showPreCombatDialog, processFleePenalty, selectAttackZone, selectDefense, executeAttack } from '../combat/combat.js';
export { victory, defeat, fleeCombat, closeVictory, closeDefeat, pvpDraw, closeDraw, setMonsterInactive, ensureVictoryIfDead, _cleanupCombatState, arenaDefeat, checkArenaBoundary } from '../combat/combat-resolution.js';
export { startPvPCombat } from '../combat/combat-pvp.js';
export { updateCombatUI, updateCombatPlayerEquipment, updateCombatEnemyEquipment } from '../combat/combat-ui.js';
