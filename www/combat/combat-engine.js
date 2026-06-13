// Combat Engine -- core combat lifecycle
import { gameState } from '../player/index.js';
import { showNotification, addEventLog } from '../auth-ui/ui-controller.js';
import { updateCombatPlayerEquipment, updateCombatUI } from './combat-ui.js';
import { closeVictory, victory, defeat } from './combat-resolution.js';
import { bus } from '../core/event-bus.js';


// ==================== COMBAT STATE ====================
let selectedAttackZone = null;
let selectedDefenseZone = null;
let selectedTargetId = null; // New for multi-target combat

// State accessors for cross-module use
export function getSelectedAttackZone() { return selectedAttackZone; }
export function setSelectedAttackZone(v) { selectedAttackZone = v; }
export function getSelectedDefenseZone() { return selectedDefenseZone; }
export function setSelectedDefenseZone(v) { selectedDefenseZone = v; }
export function getSelectedTargetId() { return selectedTargetId; }
export function setSelectedTargetId(v) { selectedTargetId = v; }

// ==================== COMBAT INITIATION ====================

export function startCombat(monster, isStatic = false) {
    const combatMonster = { ...monster };

    // Ensure HP is numeric
    combatMonster.hp = Number(combatMonster.hp) || 100;
    combatMonster.maxHp = Number(combatMonster.maxHp) || combatMonster.hp;
    combatMonster.damage = Number(combatMonster.damage) || 10;
    combatMonster.defense = Number(combatMonster.defense) || 0;

    if (!Number.isFinite(combatMonster.maxHp) || combatMonster.maxHp <= 0) {
        combatMonster.maxHp = 100;
    }
    if (!Number.isFinite(combatMonster.hp) || combatMonster.hp <= 0) {
        combatMonster.hp = combatMonster.maxHp;
    }

    console.log(`🎮 Combat start with ${combatMonster.name}: HP=${combatMonster.hp}/${combatMonster.maxHp}, DMG=${combatMonster.damage}, DEF=${combatMonster.defense}`);

    gameState.combat = {
        monster: combatMonster,
        enemies: [combatMonster], // Support for multiple enemies
        allies: [], // Will be populated from group
        turn: 'player',
        isStatic,
        resolved: false,
        log: [],
        arena: null // Arena data for boundary enforcement
    };

    // Populate allies from group if nearby
    if (gameState.currentGroup && gameState.currentGroup.members) {
        const myCharId = window._currentCharacterId;
        Object.entries(gameState.currentGroup.members).forEach(([charId, member]) => {
            if (charId !== myCharId) {
                gameState.combat.allies.push({
                    id: charId,
                    name: member.name,
                    level: member.level || 1,
                    hp: 100 + ((member.level || 1) * 10),
                    maxHp: 100 + ((member.level || 1) * 10)
                });
            }
        });
    }

    // Create arena for all combats
    const hasAllies = gameState.combat.allies.length > 0;
    const arenaId = combatMonster.battleId ? 'arena_' + combatMonster.battleId : 'arena_' + Date.now();
    const arenaCenter = { ...gameState.player.position };
    const arenaRadius = 50; // 50 meters
    gameState.combat.arena = { id: arenaId, center: arenaCenter, radius: arenaRadius };

    // Створити арену в RTDB (видима всім)
    const participants = [window._currentCharacterId];
    if (hasAllies) {
        gameState.combat.allies.forEach(a => participants.push(a.id));
    }
    if (combatMonster.isPlayer && combatMonster.id) {
        // Запобігаємо дублюванню якщо б'ємо самого себе при тестуванні
        if (!participants.includes(combatMonster.id)) {
            participants.push(combatMonster.id); // Додаємо опонента в учасники
        }
    }

    // Імпортуємо createArenaRTDB якщо воно не імпортовано глобально
    import('../firebase/firebase-service.js').then(({ createArenaRTDB, updatePlayerStatus }) => {
        if (createArenaRTDB) createArenaRTDB(arenaId, arenaCenter, arenaRadius, participants, combatMonster.isPlayer ? 'pvp' : 'pve');

        // Оновити статус гравця
        const charId = window._currentCharacterId;
        if (charId && updatePlayerStatus) {
            updatePlayerStatus(charId, 'in_combat', { combatId: arenaId });
        }
    });

    // Рендер арени на локальній мапі
    import('../map/map.js').then(m => m.renderArena(arenaId, arenaCenter, arenaRadius));

    selectedAttackZone = null;
    selectedDefenseZone = null;
    selectedTargetId = combatMonster.id;

    addEventLog(`Combat: ${monster.name} (Lv.${monster.level})`, 'combat');

    document.getElementById('combat-screen').classList.remove('hidden');
    document.getElementById('combat-log').innerHTML = '<p class="text-yellow-400">⚔️ Combat started!</p>';

    updateCombatPlayerEquipment();
    updateCombatUI();

    document.querySelectorAll('.enemy-zone').forEach(z => z.classList.remove('selected-attack'));
    document.querySelectorAll('.defense-btn').forEach(b => b.classList.remove('selected-defense'));
    document.getElementById('attack-btn').disabled = true;

    bus.emit('combat:started', { monster: combatMonster, isStatic });
}





// ==================== GROUP COMBAT ====================

/**
 * Розпочати груповий бій з перевіркою досяжності всіх членів групи.
 */
export async function startGroupCombat(monster, isStatic = false) {
    if (!gameState.currentGroup) {
        // Немає групи — звичайний бій
        startCombat(monster, isStatic);
        return;
    }

    const { checkGroupProximity } = await import('../gameplay/groups.js');
    const result = checkGroupProximity(monster.lat, monster.lng);

    if (!result.canAttack) {
        showNotification(`⚠️ Group members too far: ${result.outOfRange.join(', ')}`, 'warning');
        addEventLog(`Group attack failed — ${result.outOfRange.length} member(s) out of range`, 'warning');
        return;
    }

    // Формуємо дані для Уніфікованого Бою (Фаза 1)
    const charId = window._currentCharacterId;
    const groupId = gameState.currentGroup.id;
    const combatId = 'combat_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);

    // Підготовка учасників команди А (Група)
    const teamAParticipants = {};
    for (const [mId, mData] of Object.entries(gameState.currentGroup.members || {})) {
        teamAParticipants[mId] = {
            hp: 100, // TODO: брати реальні HP
            maxHp: 100,
            name: mData.name,
            avatar: mData.avatar || '🧙'
        };
    }

    // Підготовка учасників команди B (Монстр)
    const monsterId = monster.id || ('monster_' + Date.now());
    const teamBParticipants = {
        [monsterId]: {
            hp: monster.hp || 100,
            maxHp: monster.hp || 100,
            name: monster.name || 'Monster',
            avatar: monster.avatar || '👹',
            level: monster.level || 1,
            class: monster.class || 'Monster',
            xpReward: monster.xpReward || 10,
            goldReward: monster.goldReward || 5,
            isStatic: isStatic
        }
    };

    const { createUnifiedCombatRTDB, setGroupActiveCombatRTDB, createArenaRTDB } = await import('../firebase/firebase-service.js');

    // Create arena
    const arenaId = 'arena_' + Date.now();
    const arenaCenter = { ...gameState.player.position };
    const arenaRadius = 50; // 50 meters
    const arena = { id: arenaId, center: arenaCenter, radius: arenaRadius };

    const combatData = {
        type: "pve",
        status: "active",
        initiatorId: charId,
        teams: {
            teamA: {
                entityType: "group",
                entityId: groupId,
                participants: teamAParticipants
            },
            teamB: {
                entityType: "monster",
                entityId: monsterId,
                participants: teamBParticipants
            }
        },
        currentRound: 1,
        moves: {},
        arena: arena
    };

    showNotification("⚔️ Initiating Unified Group Combat...", "info");

    // 1. Створюємо кімнату бою
    const created = await createUnifiedCombatRTDB(combatId, combatData);
    if (created) {
        // Sync arena to all players via RTDB
        await createArenaRTDB(arenaId, arenaCenter, arenaRadius, Object.keys(teamAParticipants), 'pve');

        // 2. Встановлюємо activeCombat для групи (це буде тригером для Фази 2)
        await setGroupActiveCombatRTDB(groupId, combatId);

        // Більше не викликаємо локальний startCombat. Тепер все йде через joinUnifiedCombat
        joinUnifiedCombat(combatId);
    } else {
        showNotification("❌ Failed to initiate unified combat", "error");
    }
}

let _unifiedCombatUnsub = null;

/**
 * Приєднатися до уніфікованого бою (Фаза 2 та 3)
 */
export async function joinUnifiedCombat(combatId) {
    console.log(`⚔️ Joining Unified Combat: ${combatId}`);

    // Закриваємо інші модалки (інвентар, магазин, зустрічі тощо)
    const encounterDialog = document.getElementById('encounter-dialog');
    if (encounterDialog) encounterDialog.classList.add('hidden');

    // Підписуємося на оновлення бою
    const { subscribeToUnifiedCombat, updatePlayerStatus } = await import('../firebase/firebase-service.js');

    if (_unifiedCombatUnsub) _unifiedCombatUnsub();

    _unifiedCombatUnsub = subscribeToUnifiedCombat(combatId, (data) => {
        if (!data) {
            console.log("Combat ended or deleted.");
            closeVictory(); // Або інша логіка закриття
            return;
        }

        const myCharId = window._currentCharacterId;

        // Мапінг даних RTDB на існуючий формат gameState.combat для відображення в UI
        const isPvE = data.type === 'pve';

        // Знаходимо основну ціль (монстра або гравця-противника)
        const enemiesDict = data.teams.teamB.participants || {};
        const enemyKeys = Object.keys(enemiesDict);
        const mainEnemyId = enemyKeys[0];
        const mainEnemyData = mainEnemyId ? enemiesDict[mainEnemyId] : null;

        if (!mainEnemyData) return; // Чекаємо на валідні дані

        // Збираємо союзників (усіх з teamA крім нас)
        const allies = [];
        const teamADict = data.teams.teamA.participants || {};

        // Синхронізуємо локальне HP гравця з сервером
        if (teamADict[myCharId]) {
            gameState.player.hp = teamADict[myCharId].hp;
        }

        for (const [id, participant] of Object.entries(teamADict)) {
            if (id !== myCharId) {
                allies.push({ id, ...participant });
            }
        }

        gameState.combat = {
            id: combatId,
            isUnified: true,
            status: data.status,
            initiatorId: data.initiatorId,
            currentRound: data.currentRound || 1,
            monster: { id: mainEnemyId, ...mainEnemyData, isPlayer: !isPvE },
            enemies: Object.entries(enemiesDict).map(([id, p]) => ({ id, ...p })),
            allies: allies,
            turn: 'player', // Завжди показуємо UI для ходу, поки статус active
            resolved: data.status === 'finished',
            log: data.log || [], // Беремо лог з сервера
            arena: data.arena || gameState.combat?.arena || null
        };

        if (gameState.combat.arena) {
            import('../map/map.js').then(({ renderArena }) => {
                if (renderArena) renderArena(gameState.combat.arena.id, gameState.combat.arena.center, gameState.combat.arena.radius);
            });
        }

        // Оновлюємо статус гравця
        updatePlayerStatus(myCharId, 'in_combat', { combatId });

        // Відображаємо екран бою
        document.getElementById('combat-screen').classList.remove('hidden');

        const logEl = document.getElementById('combat-log');
        if (!gameState.combat.log.length) {
            logEl.innerHTML = '<p class="text-yellow-400">⚔️ Unified Combat started!</p>';
        } else {
            logEl.innerHTML = gameState.combat.log.map(msg => `<p class="text-sm">${msg}</p>`).join('');
            logEl.scrollTop = logEl.scrollHeight;
        }

        // Оновлюємо UI за допомогою існуючих функцій
        updateCombatUI();

        // Керування кнопкою атаки
        const myMove = data.moves?.[data.currentRound]?.[myCharId];
        const attackBtn = document.getElementById('attack-btn');
        if (attackBtn) {
            // Якщо гравець мертвий, гра закінчена або хід зроблено
            if (myMove || data.status === 'finished' || gameState.player.hp <= 0) {
                attackBtn.disabled = true;
                attackBtn.innerHTML = gameState.player.hp <= 0 ? `<span>💀 Dead</span>` : `<span>⏳ Waiting...</span>`;
            } else {
                attackBtn.disabled = false;
                attackBtn.innerHTML = `<span>⚔️ Attack</span>`;
            }
        }

        // Якщо бій завершено — показуємо екран перемоги/поразки через паузу
        if (data.status === 'finished') {
            const lastLog = data.log ? data.log[data.log.length - 1] : '';
            const isVictory = lastLog.includes('Victory');

            setTimeout(() => {
                if (gameState.combat && gameState.combat.id === combatId) {
                    if (isVictory) {
                        victory();
                    } else {
                        defeat();
                    }
                }
            }, 2000); // 2 сек щоб прочитати лог
            return;
        }

        // Фаза 4: Якщо я ініціатор, перевіряю чи всі живі здали хід
        if (data.initiatorId === myCharId && data.status === 'active') {
            const round = data.currentRound || 1;
            const currentMoves = (data.moves && data.moves[round]) ? data.moves[round] : {};

            // Рахуємо тільки ЖИВИХ гравців
            const alivePlayersCount = Object.values(teamADict).filter(p => p.hp > 0).length;

            if (Object.keys(currentMoves).length === alivePlayersCount && alivePlayersCount > 0) {
                // ПРЕДОТВРАЩЕНИЕ ДАБЛ-ВЫЗОВА (Дебаунс)
                if (window._resolvingRound === round) return;
                window._resolvingRound = round;
                resolveUnifiedRound(combatId, data);
            }
        }
    });
}

/**
 * Серверна логіка (виконується на клієнті ініціатора)
 */
async function resolveUnifiedRound(combatId, data) {
    console.log(`⚔️ Resolving round ${data.currentRound}`);
    const round = data.currentRound || 1;
    const moves = data.moves[round];
    const log = data.log || [];
    const teamA = data.teams.teamA.participants;
    const teamB = data.teams.teamB.participants;

    const mainEnemyId = Object.keys(teamB)[0];
    const monster = teamB[mainEnemyId];

    if (monster.hp <= 0) return; // Уже мертвий

    // 1. Атаки гравців
    for (const [charId, move] of Object.entries(moves)) {
        const player = teamA[charId];
        if (player.hp <= 0) continue; // Мертві не б'ють

        const targetId = move.targetId || mainEnemyId;
        const target = teamB[targetId];

        if (target && target.hp > 0) {
            // MVP: Проста математика шкоди (15-25). Можна інтегрувати calculateDamage пізніше
            const dmg = Math.floor(Math.random() * 10) + 15;
            target.hp -= dmg;
            if (target.hp < 0) target.hp = 0;
            log.push(`${player.name} hit ${target.name} for ${dmg} dmg`);
        }
    }

    // 2. Атаки монстра
    if (monster.hp > 0) {
        const alivePlayers = Object.keys(teamA).filter(id => teamA[id].hp > 0);
        if (alivePlayers.length > 0) {
            // Монстр б'є один раз випадкового живого гравця
            const randomTargetId = alivePlayers[Math.floor(Math.random() * alivePlayers.length)];
            const target = teamA[randomTargetId];
            const dmg = Math.floor(Math.random() * 8) + 10;
            target.hp -= dmg;
            if (target.hp < 0) target.hp = 0;
            log.push(`💥 ${monster.name} hit ${target.name} for ${dmg} dmg`);
        }
    }

    // 3. Статус
    const isMonsterDead = monster.hp <= 0;
    const allPlayersDead = Object.keys(teamA).every(id => teamA[id].hp <= 0);

    let newStatus = data.status;
    if (isMonsterDead || allPlayersDead) {
        newStatus = 'finished';
        log.push(isMonsterDead ? '✨ Victory!' : '💀 Defeat!');
    }

    const { updateUnifiedCombatRTDB } = await import('../firebase/firebase-service.js');
    await updateUnifiedCombatRTDB(combatId, {
        'teams/teamA/participants': teamA,
        'teams/teamB/participants': teamB,
        status: newStatus,
        currentRound: round + 1,
        log: log.slice(-20) // Залишаємо останні 20 логів
    });
}

/**
 * Розподілити шкоду рандомно серед групи.
 * Один удар монстра потрапляє в одного випадкового члена групи.
 * @param {Array} targetGroup - масив [{type, name, data}]
 * @param {number} damage - шкода за удар
 * @returns {{ victim: object, damage: number }}
 */
export function distributeDamage(targetGroup, damage) {
    const victim = targetGroup[Math.floor(Math.random() * targetGroup.length)];
    return { victim, damage };
}
