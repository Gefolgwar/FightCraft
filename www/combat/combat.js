// Combat module -- attack execution, zone selection, pre-combat dialog, window globals
import { gameState, recalculateStats, saveGame } from '../player/index.js';
import { ITEMS_DB } from '../world/index.js';
import { showNotification, addEventLog, updateHUD } from '../ui/index.js';
import { renderStaticMonsters } from '../map/index.js';
import {
    startCombat, startGroupCombat, distributeDamage,
    getSelectedAttackZone, setSelectedAttackZone,
    getSelectedDefenseZone, setSelectedDefenseZone,
    getSelectedTargetId
} from './combat-engine.js';
import { updateCombatUI } from './combat-ui.js';
import {
    victory, defeat, setMonsterInactive,
    fleeCombat, closeVictory, closeDefeat, closeDraw,
    arenaDefeat, checkArenaBoundary
} from './combat-resolution.js';
import { startPvPCombat } from './combat-pvp.js';
import { session } from '../core/session.js';

// ==================== COMBAT INITIATION ====================

export function showPreCombatDialog(monster, isStatic = false) {
    let dialog = document.getElementById('poi-dialog');
    if (!dialog) {
        dialog = document.createElement('div');
        dialog.id = 'poi-dialog';
        dialog.className = 'fixed inset-0 z-[5000] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm';
        document.body.appendChild(dialog);
    }

    dialog.innerHTML = `
        <div class="menu-panel rounded-2xl p-6 w-full max-w-sm text-center border-2 border-red-600/50 bg-gray-900">
            <div class="text-6xl mb-4 animate-bounce">⚔️</div>
            <h2 class="text-xl font-bold mb-2 text-red-500">Enemy Encounter!</h2>
            <div class="bg-black/40 rounded-xl p-4 mb-6 border border-gray-800">
                <p class="text-lg font-bold text-white">${monster.name}</p>
                <p class="text-sm text-gray-400">Level ${monster.level} ${monster.class || 'Monster'}</p>
                <div class="flex justify-center gap-4 mt-2 text-xs">
                    <span class="text-red-400">⚔️ DMG: ${monster.damage}</span>
                    <span class="text-blue-400">🛡️ HP: ${monster.hp}</span>
                </div>
            </div>

            <p class="text-xs text-yellow-500 mb-6 font-bold">
                ⚠️ Fleeing penalty: -5% XP and monster disappears for 1 hour!
            </p>

            <div class="flex flex-col gap-3">
                <button id="start-combat-btn" class="py-4 bg-red-700 hover:bg-red-600 rounded-xl font-bold uppercase tracking-widest text-xs shadow-lg shadow-red-900/50 transition-all">
                    ⚔️ FIGHT!
                </button>
                <button id="flee-combat-btn" class="py-3 bg-gray-700 hover:bg-gray-600 rounded-xl font-bold uppercase text-xs text-gray-300">
                    🏃 FLEE (-5% XP)
                </button>
            </div>
        </div>
    `;

    dialog.classList.remove('hidden');

    document.getElementById('start-combat-btn').onclick = () => {
        dialog.classList.add('hidden');
        // Якщо є група — використати груповий бій з перевіркою досяжності
        if (gameState.currentGroup) {
            startGroupCombat(monster, isStatic);
        } else {
            startCombat(monster, isStatic);
        }
    };

    document.getElementById('flee-combat-btn').onclick = () => {
        dialog.classList.add('hidden');
        processFleePenalty(monster);
    };
}

export function processFleePenalty(monster) {
    // 30% Gold Loss
    const goldLoss = Math.floor(gameState.player.gold * 0.3);
    gameState.player.gold -= goldLoss;

    // 1 Item Loss (if any)
    let itemLossMsg = '';
    if (gameState.inventory.length > 0) {
        const idx = Math.floor(Math.random() * gameState.inventory.length);
        const lostItem = gameState.inventory[idx];
        const lostItemName = ITEMS_DB[lostItem.id]?.name || 'Unknown Item';
        gameState.inventory.splice(idx, 1);
        itemLossMsg = `, Item Lost: ${lostItemName}`;
    }

    // -5% XP Loss
    const xpLoss = Math.floor(Number(gameState.player.xp) * 0.05);
    gameState.player.xp = BigInt(gameState.player.xp) - BigInt(xpLoss);
    if (gameState.player.xp < 0n) gameState.player.xp = 0n;

    // 1 Hour Cooldown for Monster
    if (monster.id && !monster.isPlayer) {
        setMonsterInactive(monster.id, 60 * 60 * 1000); // 1 hour
    }

    showNotification(`🏃 Fled! Lost ${goldLoss} Gold${itemLossMsg}, -${xpLoss} XP`, 'warning');
    addEventLog(`Fled from ${monster.name}. Lost ${goldLoss}g${itemLossMsg}, ${xpLoss}xp`, 'warning');

    updateHUD();
    saveGame();
    renderStaticMonsters(true);
}

// ==================== ZONE SELECTION ====================
export function selectAttackZone(zone) {
    setSelectedAttackZone(zone);
    document.querySelectorAll('.enemy-zone').forEach(z => {
        z.classList.remove('selected-attack');
        if (z.dataset.zone === zone) {
            z.classList.add('selected-attack');
        }
    });
    checkCanAttack();
    addEventLog(`Attack target selected: ${zone}`, 'combat');
}

export function selectDefense(defense) {
    setSelectedDefenseZone(defense);
    document.querySelectorAll('.defense-btn').forEach(b => {
        b.classList.remove('selected-defense');
        if (b.dataset.defense === defense) {
            b.classList.add('selected-defense');
        }
    });
    checkCanAttack();
}

function checkCanAttack() {
    const selectedAttackZone = getSelectedAttackZone();
    const selectedDefenseZone = getSelectedDefenseZone();
    const btn = document.getElementById('attack-btn');
    if (btn) {
        // If PvP and waiting, always disabled
        if (gameState.combat?.isPvP && gameState.combat?.isWaiting) {
            btn.disabled = true;
            return;
        }
        btn.disabled = !(selectedAttackZone && selectedDefenseZone);
    }
}

// ==================== ATTACK EXECUTION ====================
export async function executeAttack() {
    const selectedAttackZone = getSelectedAttackZone();
    const selectedDefenseZone = getSelectedDefenseZone();
    const selectedTargetId = getSelectedTargetId();
    if (!selectedAttackZone || !selectedDefenseZone || !gameState.combat) return;
    const combat = gameState.combat;
    const target = combat.enemies.find(e => e.id === selectedTargetId) || combat.monster;

    if (combat.resolved) return;

    // --- UNIFIED GROUP COMBAT (RTDB SYNC) ---
    if (combat.isUnified) {
        const { submitUnifiedCombatMove } = await import('../firebase/index.js');
        const myCharId = session.currentCharacterId;

        console.log(`⚔️ Executing Unified Combat Move. Zone: ${selectedAttackZone}`);

        const success = await submitUnifiedCombatMove(combat.id, combat.currentRound, myCharId, {
            attack: selectedAttackZone,
            defend: selectedDefenseZone,
            targetId: selectedTargetId || combat.monster.id
        });

        if (success) {
            // UI feedback: Disable attack button, show waiting
            const attackBtn = document.getElementById('attack-btn');
            if (attackBtn) {
                attackBtn.disabled = true;
                attackBtn.innerHTML = `<span>⏳ Waiting for group...</span>`;
            }
            const logEl = document.getElementById('combat-log');
            logEl.innerHTML += `<p class="text-gray-400">Move submitted. Waiting for others...</p>`;
            logEl.scrollTop = logEl.scrollHeight;
        } else {
            showNotification("❌ Error submitting move", "error");
        }
        return;
    }

    const p = recalculateStats();
    const logEl = document.getElementById('combat-log');

    console.log(`⚔️ Executing Attack. PvP Mode: ${combat.isPvP}, Zone: ${selectedAttackZone}`);

    if (combat.isPvP) {
        // PvP Sync Logic: Use BattleLogic
        await gameState.combat.logic.submitChoice(selectedAttackZone, selectedDefenseZone || 'head-body');
        return;
    }

    // --- 1. Player Turn (Single Player) ---
    const pResult = calculateDamage(p, target, selectedAttackZone);
    applyDamageToTarget(target, pResult, 'You', selectedAttackZone);

    // --- 2. Allies Turn (AI or simplified sync) ---
    combat.allies.forEach(ally => {
        if (target.hp <= 0) return;
        const allyZone = ['head', 'body', 'belt', 'legs'][Math.floor(Math.random() * 4)];
        const allyStats = { derivedDamage: 10 + (ally.level * 2), hitChance: 75, critChance: 10 };

        const aResult = calculateDamage(allyStats, target, allyZone);
        applyDamageToTarget(target, aResult, ally.name, allyZone);
    });

    // --- 3. Monster(s) Response ---
    // Monster gets N attacks (one per group participant: player + allies)
    if (target.hp > 0) {
        const participants = [{ type: 'player', name: 'You', data: gameState.player }, ...combat.allies.map(a => ({ type: 'ally', name: a.name, data: a }))];
        const numAttacks = participants.length; // 1 attack per group member

        for (let i = 0; i < numAttacks; i++) {
            if (target.hp <= 0) break;
            const { victim } = distributeDamage(participants, 0);
            const mAttackZone = ['head', 'body', 'belt', 'legs'][Math.floor(Math.random() * 4)];
            const mResult = calculateDamage({ derivedDamage: target.damage, hitChance: 75, critChance: 5 }, victim.data, mAttackZone, true);

            if (mResult.hit) {
                if (victim.type === 'player' && Math.random() * 100 < (p.dodgeChance || 0)) {
                    logEl.innerHTML += `<p class="text-blue-400">🏃 You DODGED ${target.name}'s attack!</p>`;
                } else {
                    victim.data.hp -= mResult.damage;
                    if (victim.type === 'player') gameState.player.lastDamageTime = Date.now();
                    logEl.innerHTML += `<p class="text-red-400">👹 ${target.name} hit ${victim.name} (${mAttackZone}): ${mResult.damage}</p>`;
                }
            } else {
                logEl.innerHTML += `<p class="text-blue-400">🛡️ ${victim.name} blocked ${target.name}'s attack!</p>`;
            }
        }
    }

    logEl.scrollTop = logEl.scrollHeight;
    updateCombatUI();

    if (target.hp <= 0) {
        victory();
    } else if (gameState.player.hp <= 0) {
        setTimeout(() => defeat(), 500);
    }
}

function calculateDamage(attackerStats, target, zone, isMonster = false) {
    let hitChance = attackerStats.hitChance || 75;
    const isCrit = Math.random() * 100 < (attackerStats.critChance || 5);
    let dmg = Math.max(1, (attackerStats.derivedDamage || 10) - (target.defense || 0));
    if (isCrit) dmg *= 2;

    return {
        hit: Math.random() * 100 < hitChance,
        damage: dmg,
        crit: isCrit
    };
}

function applyDamageToTarget(target, result, attackerName, zone) {
    const logEl = document.getElementById('combat-log');
    if (result.hit) {
        target.hp = Math.max(0, target.hp - result.damage);
        logEl.innerHTML += `<p class="text-green-400">⚔️ ${attackerName} ${result.crit ? 'CRIT!' : 'Hit'} ${zone}: ${result.damage} damage</p>`;

        // Visual flash for monster
        if (target.id === gameState.combat.monster.id) {
            const sprite = document.querySelector('.enemy-sprite');
            if (sprite) {
                sprite.classList.add('damage-flash');
                setTimeout(() => sprite.classList.remove('damage-flash'), 300);
            }
        }
    } else {
        logEl.innerHTML += `<p class="text-gray-400">❌ ${attackerName} missed ${target.name}!</p>`;
    }
}

// Delegated click handler for Combat UI actions
document.addEventListener('click', (e) => {
    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;

    const action = actionEl.dataset.action;
    switch (action) {
        case 'select-attack-zone': {
            const zone = actionEl.dataset.zone;
            selectAttackZone(zone);
            break;
        }
        case 'select-defense': {
            const defense = actionEl.dataset.defense;
            selectDefense(defense);
            break;
        }
        case 'execute-attack': {
            executeAttack();
            break;
        }
        case 'flee-combat': {
            fleeCombat();
            break;
        }
        case 'close-victory': {
            closeVictory();
            break;
        }
        case 'close-draw': {
            closeDraw();
            break;
        }
        case 'close-defeat': {
            closeDefeat();
            break;
        }
    }
});
