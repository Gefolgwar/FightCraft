// Combat UI -- rendering and visual updates
import { gameState, recalculateStats } from '../player/index.js';
import { ITEMS_DB, AFFIXES } from '../world/index.js';
import { ensureVictoryIfDead } from './combat-resolution.js';

// ==================== COMBAT UI ====================
export function updateCombatUI() {
    if (!gameState.combat) return;
    const m = gameState.combat.monster;
    const p = recalculateStats();


    if (gameState.combat.resolved && m.hp > 0) gameState.combat.resolved = false;

    if (m.hp <= 0) {
        ensureVictoryIfDead();
        return;
    }

    // --- Player Stats ---
    document.getElementById('combat-player-avatar').textContent = gameState.player.avatar || '🧙';
    // Fix Name Display
    const nameEl = document.getElementById('combat-player-name');
    if (nameEl) nameEl.textContent = gameState.player.name || 'Hero';

    document.getElementById('combat-player-level').textContent = p.level;
    document.getElementById('combat-player-hp').style.width = (p.hp / p.maxHp * 100) + '%';
    document.getElementById('combat-player-hp-text').textContent = `${Math.max(0, Math.floor(p.hp))}/${p.maxHp}`;
    document.getElementById('combat-player-dmg').textContent = p.derivedDamage;
    document.getElementById('combat-player-def').textContent = p.effective.defense || 0;
    document.getElementById('combat-player-hit').textContent = p.hitChance + '%';
    document.getElementById('combat-player-crit').textContent = p.critChance + '%';

    // --- Group Allies ---
    const alliesEl = document.getElementById('combat-allies');
    if (alliesEl) {
        alliesEl.innerHTML = (gameState.combat.allies || []).map(ally => `
            <div class="bg-gray-800/80 border border-blue-500/50 rounded-lg p-2 flex items-center gap-2 min-w-[120px]">
                <div class="text-2xl">👤</div>
                <div class="flex-1">
                    <div class="text-[10px] font-bold text-blue-300 truncate w-20">${ally.name}</div>
                    <div class="h-1.5 bg-black rounded-full overflow-hidden mt-1">
                        <div class="bg-green-500 h-full" style="width: ${(ally.hp / ally.maxHp * 100)}%"></div>
                    </div>
                </div>
            </div>
        `).join('');
    }

    // Enemy info
    document.getElementById('combat-enemy-icon').textContent = m.icon;
    document.getElementById('combat-enemy-name').textContent = m.name;
    document.getElementById('combat-enemy-level').textContent = m.level;

    const colors = { normal: 'bg-gray-600', champion: 'bg-blue-600', unique: 'bg-yellow-600', superUnique: 'bg-orange-600' };
    const names = { normal: 'Normal', champion: 'Champion', unique: 'Unique', superUnique: 'Super Unique' };
    const classEl = document.getElementById('combat-enemy-class');
    if (classEl) {
        classEl.className = `text-xs px-1 rounded ${colors[m.class]}`;
        classEl.textContent = names[m.class];
    }

    // Enemy affixes
    const affixesEl = document.getElementById('combat-enemy-affixes');
    if (affixesEl) {
        affixesEl.innerHTML = (m.affixes || []).map(a =>
            `<span class="text-xs px-1 rounded ${AFFIXES[a].class}">${AFFIXES[a].name}</span>`
        ).join('');
    }

    // Enemy HP
    if (m.hp > m.maxHp) m.hp = m.maxHp;
    document.getElementById('enemy-hp-bar').style.width = (m.hp / m.maxHp * 100) + '%';
    document.getElementById('enemy-hp-text').textContent = `${Math.max(0, Math.round(m.hp))}/${m.maxHp}`;

    // Enemy stats
    document.getElementById('combat-enemy-dmg').textContent = m.damage;
    document.getElementById('combat-enemy-def').textContent = m.defense;
    // enemy stats (Updated to match Player UI: Dmg, Def, Hit, Crit)
    document.getElementById('combat-enemy-dmg').textContent = m.damage;
    document.getElementById('combat-enemy-def').textContent = m.defense;

    // Check if we have hit/crit stats, otherwise use defaults
    const hit = m.hitChance || 80;
    const crit = m.critChance || 5;

    // Use existing slots for Health/Type to show Hit/Crit instead
    // We need to change the LABELS first in the HTML which are static?
    // Actually the HTML structure is:
    // <div class="flex justify-between"><span class="text-gray-400">❤️ Health:</span><span id="combat-enemy-hp-stat" ...></span></div>
    // We should change the INNER HTML of the parent or just change textContent of the label if we could select it.
    // Easier: Just replace the content of the container lines if we can identify them.
    // The previous code selected by ID. I'll just change the text content of the VALUES and assume the labels are static for now,
    // BUT the user wants the LABELS to match too.
    // "Ті ж самі параметри треба показувати"

    // I will rewrite the stats block entirely using innerHTML to be safe and correct.
    const statsContainer = document.getElementById('combat-enemy-dmg').parentElement.parentElement;
    if (statsContainer) {
        statsContainer.innerHTML = `
            <div class="flex justify-between"><span class="text-gray-400">⚔️ Damage:</span><span id="combat-enemy-dmg" class="text-orange-400">${m.damage}</span></div>
            <div class="flex justify-between"><span class="text-gray-400">🛡️ Defense:</span><span id="combat-enemy-def" class="text-blue-400">${m.defense}</span></div>
            <div class="flex justify-between"><span class="text-gray-400">🎯 Hit:</span><span id="combat-enemy-hit" class="text-green-400">${hit}%</span></div>
            <div class="flex justify-between"><span class="text-gray-400">💫 Crit:</span><span id="combat-enemy-crit" class="text-yellow-400">${crit}%</span></div>
        `;
    }
}

export function updateCombatPlayerEquipment() {
    const slots = ['helmet', 'armor', 'shield', 'sword', 'boots', 'gloves', 'belt'];
    const defaults = { helmet: '🪖', armor: '🦺', shield: '🛡️', sword: '⚔️', boots: '👢', gloves: '🧤', belt: '🥋' };

    slots.forEach(slot => {
        const el = document.getElementById(`combat-player-${slot}`);
        if (el) {
            const itemId = gameState.equipment[slot];
            if (itemId && ITEMS_DB[itemId]) {
                el.textContent = ITEMS_DB[itemId].icon;
                el.classList.add('equipped');
            } else {
                el.textContent = defaults[slot];
                el.classList.remove('equipped');
            }
        }
    });

    updateCombatEnemyEquipment();
}

export function updateCombatEnemyEquipment() {
    const m = gameState.combat.monster;
    if (!m || !m.isPlayer) {
        // Clear or Hide if not PvP? Or just leave default.
        // For monsters, maybe hide slots?
        // For now, let's just return.
        return;
    }

    // Opponent equipment should be in m.equipment if passed correctly.
    // In startPvPCombat, we should ensure we attach 'equipment' to pvpEnemy.
    const equipment = m.equipment || {};

    const slots = ['helmet', 'armor', 'shield', 'sword', 'boots', 'gloves', 'belt'];
    const defaults = { helmet: '🪖', armor: '🦺', shield: '🛡️', sword: '⚔️', boots: '👢', gloves: '🧤', belt: '🥋' };

    slots.forEach(slot => {
        const el = document.getElementById(`combat-enemy-${slot}`);
        if (el) {
            const itemId = equipment[slot];
            if (itemId && ITEMS_DB[itemId]) {
                el.textContent = ITEMS_DB[itemId].icon;
                el.classList.add('equipped');
            } else {
                el.textContent = defaults[slot];
                el.classList.remove('equipped');
            }
        }
    });
}
