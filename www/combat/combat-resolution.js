// Combat Resolution -- victory, defeat, flee, cleanup, arena boundary
import { gameState, recalculateStats, updateSpawnedObject, getPlayerStats, setSelectedAttackZone, setSelectedDefenseZone } from '../core/gameState.js';
import { renderStaticMonsters, updateHUD, addEventLog, showNotification, claimCastle, saveGame } from '../auth-ui/ui-controller.js';
import { bus } from '../core/event-bus.js';
import { ITEMS_DB, GRID_SETTINGS } from '../world/index.js';
import { renderStaticMonsters, isInsideArena } from '../map/index.js';
import { claimCastle, getCurrentUser, removeArenaRTDB, updatePlayerStatus, updateSpawnedObject } from '../firebase/firebase-service.js';
import { setSelectedAttackZone, setSelectedDefenseZone } from './combat-engine.js';

// ==================== VICTORY & DEFEAT ====================
// ==================== VICTORY & DEFEAT ====================
export function victory() {
    if (!gameState.combat) return;

    const m = gameState.combat.monster;
    m.hp = 0;

    // Очистити арену та статус
    _cleanupCombatState();

    document.getElementById('combat-screen').classList.add('hidden');

    // --- PVP VICTORY ---
    if (m.isPlayer) {
        // Update PvP Stats
        if (!gameState.player.pvp) gameState.player.pvp = { wins: 0, losses: 0 };
        gameState.player.pvp.wins++;

        addEventLog(`PvP Victory against ${m.name}!`, 'success');
        showNotification(`🏆 Victory! Added to stats.`, 'success');

        // Update UI
        updateHUD();
        saveGame();

        document.getElementById('victory-screen').classList.remove('hidden');
        document.getElementById('reward-xp').textContent = "0 (PvP)";
        document.getElementById('reward-gold').textContent = "0";
        document.getElementById('reward-items').innerHTML = '';
        document.getElementById('level-up-notice').classList.add('hidden');

        gameState.combat = null;
        return;
    }

    // --- MONSTER VICTORY ---
    // Update static monster state
    if (gameState.combat.isStatic) {
        const staticMonsters = getStaticMonsters();
        const staticRef = staticMonsters.find(mon => mon.id === m.id);
        if (staticRef) {
            staticRef.defeated = true;
            staticRef.respawnAt = Date.now() + GRID_SETTINGS.respawnMs;
        }
    }

    // Persist defeatedAt to Firestore so ALL players see the cooldown
    const DEFEATED_COOLDOWN_MS = 30 * 60 * 1000; // 30 minutes
    if (m.id) {
        setMonsterInactive(m.id, DEFEATED_COOLDOWN_MS);
    }

    const leveledUp = window.addXP ? window.addXP(m.xpReward, 'Monster') : false;
    gameState.player.gold += m.goldReward;
    gameState.quests.monstersKilled++;
    if (m.class === 'unique' || m.class === 'superUnique') gameState.quests.uniquesKilled++;

    addEventLog(`Victory! +${m.xpReward} XP, +${m.goldReward} gold`, 'success');

    renderStaticMonsters(true);

    document.getElementById('reward-xp').textContent = m.xpReward;
    document.getElementById('reward-gold').textContent = m.goldReward;
    document.getElementById('level-up-notice').classList.toggle('hidden', !leveledUp);

    const lootItems = Object.keys(ITEMS_DB).filter(k => ITEMS_DB[k].type !== 'consumable');
    if (Math.random() < 0.3) {
        const id = lootItems[Math.floor(Math.random() * lootItems.length)];
        gameState.inventory.push({ id, quantity: 1 });
        gameState.quests.itemsCollected++;
        addEventLog(`Found: ${ITEMS_DB[id].name}`, 'item');
        document.getElementById('reward-items').innerHTML = `<p class="text-purple-400">+ ${ITEMS_DB[id].icon} ${ITEMS_DB[id].name}</p>`;
    } else {
        document.getElementById('reward-items').innerHTML = '';
    }

    document.getElementById('victory-screen').classList.remove('hidden');

    // CASTLE CAPTURE LOGIC
    if (m.isCastleGuard && m.castleId) {
        console.log(`🏰 SIEGE SUCCESS! Claiming castle ${m.castleId}...`);

        const currentUser = getCurrentUser();
        const castleData = {
            id: m.castleId,
            name: m.castleName || 'Captured Castle',
            level: m.level || 1,
            ownerId: currentUser.uid,
            ownerName: currentUser.displayName || gameState.player.name || 'Unknown Hero',
            ownerAvatar: gameState.player.avatar || '🧙',
            lastPay: Date.now(),
            lat: m.lat,
            lng: m.lng
        };

        // 1. Update remote database (Firestore)
        claimCastle(m.castleId, castleData);

        // 2. Update local player state for income processing
        if (!gameState.player.capturedCastles) gameState.player.capturedCastles = [];

        // Remove old entry if exists (overtaking)
        gameState.player.capturedCastles = gameState.player.capturedCastles.filter(c => c.id !== m.castleId);
        gameState.player.capturedCastles.push(castleData);

        addEventLog(`🏰 You have captured ${castleData.name}!`, 'success');
        showNotification(`🏰 Castle Captured! You will now receive gold income.`, 'success');

        // 3. Save local state
        saveGame();
    }

    bus.emit('combat:ended', { result: 'victory', monster: m });
    gameState.combat = null;
    updateHUD();
}

export function defeat() {
    const monsterId = gameState.combat?.monster?.id;
    const isPvP = gameState.combat?.monster?.isPlayer;

    // Очистити арену та статус
    _cleanupCombatState();

    document.getElementById('combat-screen').classList.add('hidden');
    document.getElementById('defeat-screen').classList.remove('hidden');

    if (isPvP) {
        if (!gameState.player.pvp) gameState.player.pvp = { wins: 0, losses: 0 };
        gameState.player.pvp.losses++;

        addEventLog(`PvP Defeat. Added to stats.`, 'error');
        saveGame();

        // No penalty for PvP? Or maybe full heal?
        // Let's keep current HP (which is <= 0) and let 'Revive' button handle it at 30%?
        // Standard defeat flow handles revive logic outside this function (on button click).
        // But here we usually apply penalties immediately.

        // Standard penalty application:
        const stats = getPlayerStats();
        gameState.player.hp = Math.floor(stats.maxHp * 0.1); // Recover to 10% automatically?
        // Or wait for revive button.
        // Existing logic for monster sets HP to 30% and Gold * 0.9.

        // For PvP - No Gold Penalty
        gameState.player.hp = Math.floor(stats.maxHp * 0.1); // 10% HP left

    } else {
        const p = recalculateStats();
        gameState.player.hp = Math.floor(p.maxHp * 0.3);
        gameState.player.gold = Math.floor(gameState.player.gold * 0.9);


        if (monsterId) {
            setMonsterInactive(monsterId, 5 * 60 * 1000);
            addEventLog(`Defeat! Monster is inactive for 5 minutes`, 'error');
        }
    }

    bus.emit('combat:ended', { result: 'defeat' });
    gameState.combat = null;
}

export function fleeCombat() {
    if (!gameState.combat) {
        console.log('⚠️ No active combat to flee from');
        return;
    }

    const monsterId = gameState.combat.monster?.id;
    const monsterName = gameState.combat.monster?.name || 'monster';

    console.log(`🏃 Fleeing from ${monsterName} (ID: ${monsterId})`);

    // Очистити арену та статус
    _cleanupCombatState();

    // 5% XP Penalty
    const xpPenalty = BigInt(Math.floor(Number(gameState.player.xp) * 0.05));
    if (xpPenalty > 0n) {
        gameState.player.xp -= xpPenalty;
        // Prevent XP from dropping below 0? Assuming BigInt handles it or it's handled elsewhere
        if (gameState.player.xp < 0n) gameState.player.xp = 0n;
    }

    // 1 Hour Cooldown
    if (monsterId && !gameState.combat.monster?.isPlayer) {
        setMonsterInactive(monsterId, 60 * 60 * 1000); // 1 hour
    }

    if (gameState.combat.monster?.isPlayer) {
        const battleId = gameState.combat.logic?.battleId;
        if (battleId) {
             import('../firebase/firebase-service.js').then(s => {
                 if (s.updateBattleRequestStatus) {
                     s.updateBattleRequestStatus(battleId, { status: 'fled' });
                 }
             });
        }
    }

    document.getElementById('combat-screen').classList.add('hidden');

    bus.emit('combat:ended', { result: 'flee' });
    gameState.combat = null;
    setSelectedAttackZone(null);
    setSelectedDefenseZone(null);

    showNotification(`🏃 Escaped! Lost ${xpPenalty} XP`, 'warning');
    addEventLog(`Fled from ${monsterName}. Lost ${xpPenalty} XP.`, 'warning');
    saveGame(); // Save XP loss and cooldown

    renderStaticMonsters(true);
}





export function ensureVictoryIfDead() {
    if (!gameState.combat || gameState.combat.resolved) return;
    const m = gameState.combat.monster;
    if (m.hp <= 0) {
        m.hp = 0;
        gameState.combat.resolved = true;
        setSelectedAttackZone(null);
        setSelectedDefenseZone(null);
        document.querySelectorAll('.enemy-zone').forEach(z => z.classList.remove('selected-attack'));
        document.querySelectorAll('.defense-btn').forEach(b => b.classList.remove('selected-defense'));
        const btn = document.getElementById('attack-btn');
        if (btn) btn.disabled = true;
        victory();
    }
}

// ==================== HELPERS ====================
export function closeVictory() {
    document.getElementById('victory-screen').classList.add('hidden');
    updateHUD();
}

export function closeDefeat() {
    document.getElementById('defeat-screen').classList.add('hidden');
    updateHUD();
}

// ==================== PVP DRAW ====================

/**
 * Нічия у PvP бою — обидва гравці загинули одночасно
 * Відновлює HP до 30%, не нараховує перемог/поразок
 */
export function pvpDraw() {
    // Очистити арену та статус
    _cleanupCombatState();

    document.getElementById('combat-screen').classList.add('hidden');
    document.getElementById('draw-screen').classList.remove('hidden');

    // Ініціалізуємо pvp stats якщо немає
    if (!gameState.player.pvp) gameState.player.pvp = { wins: 0, losses: 0, draws: 0 };
    if (gameState.player.pvp.draws === undefined) gameState.player.pvp.draws = 0;
    gameState.player.pvp.draws++;

    // Відновлюємо HP до 30% (компроміс — ніхто не виграв)
    const stats = recalculateStats();
    gameState.player.hp = Math.floor(stats.maxHp * 0.3);

    addEventLog(`🤝 PvP Draw! Both fighters fell simultaneously.`, 'warning');
    saveGame();

    bus.emit('combat:ended', { result: 'draw' });
    gameState.combat = null;
    updateHUD();
}

export function closeDraw() {
    document.getElementById('draw-screen').classList.add('hidden');
    updateHUD();
}

export function setMonsterInactive(monsterId, durationMs = 5 * 60 * 1000) {
    const inactiveUntil = Date.now() + durationMs;
    gameState.inactiveMonsters[monsterId] = inactiveUntil;
    console.log(`🚫 Monster ${monsterId} is inactive until ${new Date(inactiveUntil).toLocaleTimeString()}`);

    // Persist to Firestore so ALL players see the cooldown
    updateSpawnedObject(monsterId, { defeatedAt: Date.now() });
}

// Placeholder - will be imported from stats module
// getPlayerStats removed and centralized in gameState.js



// ==================== ARENA & COMBAT STATE CLEANUP ====================

/**
 * Очистити арену та повернути статус гравця
 */
export function _cleanupCombatState() {
    if (gameState.combat) {
        // Clear Active Subscriptions
        if (typeof gameState.combat.unsub === 'function') {
            gameState.combat.unsub();
            gameState.combat.unsub = null;
        }

        // Clear opponent disconnect monitoring
        if (typeof gameState.combat._unsubOpponent === 'function') {
            gameState.combat._unsubOpponent();
            gameState.combat._unsubOpponent = null;
        }
        if (gameState.combat._opponentGraceTimer) {
            clearTimeout(gameState.combat._opponentGraceTimer);
            gameState.combat._opponentGraceTimer = null;
        }

        // Clear logic timer to prevent zombie loops
        if (gameState.combat.logic && gameState.combat.logic.timer) {
            clearInterval(gameState.combat.logic.timer);
            gameState.combat.logic.timer = null;
        }
    }

    // Очистити localStorage PvP маркер
    try { localStorage.removeItem('activePvPBattleId'); } catch(e) {}

    const arena = gameState.combat?.arena;
    if (arena) {
        removeArenaRTDB(arena.id);
        import('../map/map.js').then(m => m.removeArenaFromMap(arena.id));
    }

    const charId = window._currentCharacterId;
    if (charId) {
        const newStatus = gameState.currentGroup ? 'idle' : 'idle';
        updatePlayerStatus(charId, newStatus, {
            combatId: null,
            groupId: gameState.currentGroup?.id || null
        });
    }
}

/**
 * Авто-поразка за вихід з арени
 */
export function arenaDefeat() {
    if (!gameState.combat) return;

    showNotification('🚫 You left the arena! Auto-defeat!', 'error');
    addEventLog('Left the arena — auto-defeat', 'error');

    if (gameState.combat.monster?.isPlayer) {
        const battleId = gameState.combat.logic?.battleId;
        if (battleId) {
             import('../firebase/firebase-service.js').then(s => {
                 if (s.updateBattleRequestStatus) {
                     s.updateBattleRequestStatus(battleId, { status: 'fled' });
                 }
             });
        }
    }

    defeat();
}

/**
 * Перевірка межі арени (викликається при русі гравця)
 */
export function checkArenaBoundary(lat, lng) {
    if (!gameState.combat || !gameState.combat.arena) return;

    const arena = gameState.combat.arena;
    if (!isInsideArena(lat, lng, arena.center, arena.radius)) {
        arenaDefeat();
    }
}
