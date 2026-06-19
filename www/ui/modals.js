import { gameState, recalculateStats, triggerSave } from '../player/index.js';
import { ITEMS_DB } from '../world/index.js';
import { showNotification, addEventLog } from './notifications.js';
import { updateHUD } from './hud.js';
import { bus } from '../core/event-bus.js';

function saveGame() {
    triggerSave();
}

// ==================== EQUIPMENT ====================
export function updateEquipmentDisplay() {
    const slots = ['helmet', 'armor', 'shield', 'sword', 'boots', 'gloves', 'belt'];
    const defaults = { helmet: '🪖', armor: '🦺', shield: '🛡️', sword: '⚔️', boots: '👢', gloves: '🧤', belt: '🥋' };

    slots.forEach(slot => {
        const itemId = gameState.equipment[slot];
        const icon = document.getElementById(`equip-${slot}-icon`);
        const el = document.querySelector(`[data-slot="${slot}"]`);

        if (!el || !icon) return;

        if (itemId && ITEMS_DB[itemId]) {
            icon.textContent = ITEMS_DB[itemId].icon;
            el.classList.add('equipped');
            el.classList.remove('empty');
            el.classList.add(`rarity-${ITEMS_DB[itemId].rarity}`);
        } else {
            icon.textContent = defaults[slot];
            el.classList.remove('equipped');
            el.classList.add('empty');
        }
    });
}

export function updateInventoryStats() {
    const p = recalculateStats();

    const set = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
    };

    set('inv-avatar-icon', p.avatar || '🧙');
    set('stats-hp', p.maxHp);
    set('stats-dmg', p.attack);
    set('stats-def', p.defense);
    set('stats-hit', (80 + p.agility + p.intuition) + '%');
    set('stats-crit', (p.intuition + (p.luck || 0)) + '%');
    set('stats-regen', p.regenRate);
    set('stats-vision', (100 + p.intuition * 5 + p.wisdom * 3) + 'm');
}

export function renderInventory(filter = 'all') {
    const grid = document.getElementById('inventory-grid');
    let items = gameState.inventory;

    if (filter !== 'all') {
        items = items.filter(inv => {
            const item = ITEMS_DB[inv.id];
            if (filter === 'weapon') return item?.type === 'sword';
            if (filter === 'armor') return ['helmet', 'armor', 'shield', 'boots', 'gloves', 'belt'].includes(item?.type);
            if (filter === 'consumable') return item?.type === 'consumable';
            return true;
        });
    }

    grid.innerHTML = items.map(inv => {
        const item = ITEMS_DB[inv.id];
        if (!item) return '';
        return `<div class="item-slot rarity-${item.rarity}" data-action="show-item-details" data-item-id="${inv.id}" data-item-type="${item.type}">
            <span>${item.icon}</span>
        </div>`;
    }).join('');

    document.getElementById('gold-amount').textContent = gameState.player.gold;
}

export function filterInventory(filter) {
    const buttons = document.querySelectorAll('.inv-filter');
    buttons.forEach(btn => {
        if (btn.dataset.filter === filter) {
            btn.classList.add('bg-purple-700');
            btn.classList.remove('bg-gray-700');
        } else {
            btn.classList.add('bg-gray-700');
            btn.classList.remove('bg-purple-700');
        }
    });
    renderInventory(filter);
}

export function handleEquipSlot(slot) {
    const equipped = gameState.equipment[slot];
    if (equipped) {
        gameState.inventory.push({ id: equipped, quantity: 1 });
        gameState.equipment[slot] = null;
        addEventLog(`Unequipped: ${ITEMS_DB[equipped].name}`, 'item');
        showNotification(`❌ ${ITEMS_DB[equipped].name} unequipped`, 'info');
        updateEquipmentDisplay();
        updateInventoryStats();
        updateCharacterPanel();
        renderInventory();
        updateHUD();
        saveGame();
    } else {
        const items = gameState.inventory.filter(i => ITEMS_DB[i.id]?.type === slot);
        if (items.length === 0) {
            showNotification('No items for this slot', 'info');
        } else {
            showItemDetails(items[0].id, slot);
        }
    }
}

// Forward declaration — panels.js listens for this event and refreshes the character panel.
function updateCharacterPanel() {
    bus.emit('ui:character-panel-refresh');
}

export function showItemDetails(itemId, forSlot = null) {
    const item = ITEMS_DB[itemId];
    if (!item) return;

    let canEquip = true;
    if (item.requirements) {
        for (const [stat, val] of Object.entries(item.requirements)) {
            if ((gameState.player[stat] || 0) < val) canEquip = false;
        }
    }

    document.getElementById('modal-item-icon').textContent = item.icon;
    document.getElementById('modal-item-name').textContent = item.name;

    const rarityColors = { common: 'text-gray-400', uncommon: 'text-green-400', rare: 'text-blue-400', epic: 'text-purple-400', legendary: 'text-yellow-400' };
    document.getElementById('modal-item-rarity').className = `text-sm ${rarityColors[item.rarity] || 'text-gray-400'}`;
    document.getElementById('modal-item-rarity').textContent = item.rarity ? item.rarity.charAt(0).toUpperCase() + item.rarity.slice(1) : 'Common';

    let statsHtml = '';
    if (item.stats) {
        statsHtml = '<p class="text-gray-400 text-xs mb-1">Bonuses:</p>';
        Object.entries(item.stats).forEach(([stat, val]) => {
            statsHtml += `<p class="text-green-400">+${val} ${stat}</p>`;
        });
    }
    if (item.effect?.healPercent) {
        statsHtml += `<p class="text-blue-400">💚 Restores ${item.effect.healPercent}% HP</p>`;
    }
    document.getElementById('modal-item-stats').innerHTML = statsHtml;

    let reqHtml = '';
    if (item.requirements) {
        reqHtml = '<p class="text-gray-400 text-xs mt-2">Requirements:</p>';
        Object.entries(item.requirements).forEach(([stat, val]) => {
            const current = gameState.player[stat] || 0;
            const color = current >= val ? 'text-green-400' : 'text-red-400';
            reqHtml += `<p class="${color}">${stat}: ${val} (you: ${current})</p>`;
        });
    }
    document.getElementById('modal-item-requirements').innerHTML = reqHtml;
    document.getElementById('modal-item-desc').textContent = item.desc || '';

    let actionsHtml = '';
    const slot = forSlot || item.type;

    if (item.type !== 'consumable') {
        if (canEquip) {
            actionsHtml += `<button data-action="equip-item" data-item-id="${itemId}" data-slot="${slot}" class="flex-1 py-2 bg-green-600 hover:bg-green-500 rounded-lg">Equip</button>`;
        } else {
            actionsHtml += `<button disabled class="flex-1 py-2 bg-gray-600 rounded-lg opacity-50 cursor-not-allowed">Low Stats</button>`;
        }
    } else {
        actionsHtml += `<button data-action="use-item" data-item-id="${itemId}" class="flex-1 py-2 bg-blue-600 hover:bg-blue-500 rounded-lg">Use</button>`;
    }
    actionsHtml += `<button data-action="close-item-modal" class="flex-1 py-2 bg-gray-600 hover:bg-gray-500 rounded-lg">Close</button>`;

    document.getElementById('modal-actions').innerHTML = actionsHtml;
    document.getElementById('item-modal').classList.remove('hidden');
}

export function equipItem(itemId, slot) {
    if (gameState.equipment[slot]) {
        gameState.inventory.push({ id: gameState.equipment[slot], quantity: 1 });
    }

    const idx = gameState.inventory.findIndex(i => i.id === itemId);
    if (idx !== -1) gameState.inventory.splice(idx, 1);

    gameState.equipment[slot] = itemId;

    recalculateStats();

    addEventLog(`Equipped: ${ITEMS_DB[itemId].name}`, 'item');

    closeItemModal();
    updateEquipmentDisplay();
    updateInventoryStats();
    updateCharacterPanel();
    renderInventory();
    updateHUD();
    saveGame();
    showNotification(`✅ Equipped ${ITEMS_DB[itemId].name}`, 'success');
}

export function useItem(itemId) {
    const item = ITEMS_DB[itemId];
    if (!item || item.type !== 'consumable') return;

    if (item.effect?.healPercent) {
        const heal = Math.floor(gameState.player.maxHp * item.effect.healPercent / 100);
        gameState.player.hp = Math.min(gameState.player.maxHp, gameState.player.hp + heal);
        showNotification(`💚 Used ${item.name}: +${heal} HP`, 'success');
    }

    const idx = gameState.inventory.findIndex(i => i.id === itemId);
    if (idx !== -1) gameState.inventory.splice(idx, 1);

    closeItemModal();
    updateHUD();
    renderInventory();
    saveGame();
}

export function closeItemModal() {
    document.getElementById('item-modal').classList.add('hidden');
}

// ==================== SAFE STORAGE ====================

export function openStorage() {
    const dialog = document.getElementById('storage-dialog');
    if (!dialog) {
        createStorageDialog();
    } else {
        dialog.classList.remove('hidden');
    }
    renderStorage();
}

export function closeStorage() {
    document.getElementById('storage-dialog').classList.add('hidden');
}

function createStorageDialog() {
    const dialog = document.createElement('div');
    dialog.id = 'storage-dialog';
    dialog.className = 'fixed inset-0 z-[3000] flex flex-col items-center justify-center p-4 bg-black/90 backdrop-blur-md hidden';

    dialog.innerHTML = `
        <div class="relative bg-gray-900 border-2 border-green-700 rounded-2xl w-full max-w-lg h-[80vh] flex flex-col shadow-[0_0_50px_rgba(21,128,61,0.3)]">
            <div class="p-4 border-b border-green-800 flex justify-between items-center bg-gray-800/50 rounded-t-2xl">
                 <h2 class="text-xl font-bold text-green-400" id="storage-title">📦 Safe Storage</h2>
                 <button data-action="close-storage" class="text-2xl text-gray-400 hover:text-white">✕</button>
            </div>

            <div class="flex-1 overflow-y-auto p-4 space-y-6">
                <!-- Gold Section -->
                <div class="bg-black/40 rounded-xl p-4 border border-gray-700">
                    <h3 class="text-sm font-bold text-yellow-500 mb-2 uppercase tracking-wide">Gold Stash</h3>
                    <div class="flex justify-between items-center mb-4">
                        <div class="text-center">
                            <span class="block text-gray-400 text-xs">Inventory</span>
                            <span class="text-yellow-300 font-bold" id="store-inv-gold">0</span>
                        </div>
                        <div class="text-center">
                            <span class="block text-gray-400 text-xs">Safe</span>
                            <span class="text-green-300 font-bold" id="store-safe-gold">0</span>
                        </div>
                    </div>
                    <div class="flex gap-2">
                        <button data-action="deposit-gold" class="flex-1 py-2 bg-yellow-700 hover:bg-yellow-600 rounded text-xs font-bold">Deposit All</button>
                        <button data-action="withdraw-gold" class="flex-1 py-2 bg-green-800 hover:bg-green-700 rounded text-xs font-bold">Withdraw All</button>
                    </div>
                </div>

                <!-- Items Section -->
                <div class="grid grid-cols-2 gap-4 h-full">
                    <!-- Inventory Column -->
                    <div class="bg-gray-800/30 rounded-xl p-2 border border-gray-700 flex flex-col">
                        <h4 class="text-xs text-center font-bold text-gray-400 mb-2">Backpack (Risk!)</h4>
                        <div id="storage-inv-grid" class="grid grid-cols-4 gap-1 overflow-y-auto flex-1 content-start"></div>
                    </div>

                    <!-- Safe Column -->
                    <div class="bg-green-900/10 rounded-xl p-2 border border-green-800/50 flex flex-col">
                        <h4 class="text-xs text-center font-bold text-green-400 mb-2">Safe Storage</h4>
                        <div id="storage-safe-grid" class="grid grid-cols-4 gap-1 overflow-y-auto flex-1 content-start"></div>
                    </div>
                </div>
            </div>
        </div>
    `;

    document.body.appendChild(dialog);
}

function renderStorage() {
    document.getElementById('store-inv-gold').textContent = gameState.player.gold;
    document.getElementById('store-safe-gold').textContent = gameState.storageGold || 0;

    const invGrid = document.getElementById('storage-inv-grid');
    invGrid.innerHTML = gameState.inventory.map((item, idx) => {
        const data = ITEMS_DB[item.id];
        return `<div data-action="move-item-to-storage" data-index="${idx}" class="w-10 h-10 bg-gray-700 rounded border border-gray-600 flex items-center justify-center cursor-pointer hover:bg-gray-600 text-lg" title="${data.name}">
            ${data.icon}
        </div>`;
    }).join('');

    const safeGrid = document.getElementById('storage-safe-grid');
    const storage = gameState.storage || [];
    safeGrid.innerHTML = storage.map((item, idx) => {
        const data = ITEMS_DB[item.id];
        return `<div data-action="retrieve-item-from-storage" data-index="${idx}" class="w-10 h-10 bg-green-900/40 rounded border border-green-700 flex items-center justify-center cursor-pointer hover:bg-green-800 text-lg" title="${data.name}">
            ${data.icon}
        </div>`;
    }).join('');
}

export function moveItemToStorage(index) {
    if (!gameState.storage) gameState.storage = [];

    const item = gameState.inventory[index];
    gameState.storage.push(item);
    gameState.inventory.splice(index, 1);

    renderStorage();
    updateHUD();
    saveGame();
}

export function retrieveItemFromStorage(index) {
    const item = gameState.storage[index];
    gameState.inventory.push(item);
    gameState.storage.splice(index, 1);

    renderStorage();
    updateHUD();
    saveGame();
}

export function depositGold() {
    if (gameState.player.gold > 0) {
        gameState.storageGold = (gameState.storageGold || 0) + gameState.player.gold;
        gameState.player.gold = 0;
        renderStorage();
        updateHUD();
        saveGame();
        showNotification('💰 Gold deposited into Safe Storage', 'success');
    }
}

export function withdrawGold() {
    if ((gameState.storageGold || 0) > 0) {
        gameState.player.gold += gameState.storageGold;
        gameState.storageGold = 0;
        renderStorage();
        updateHUD();
        saveGame();
        showNotification('💰 Gold withdrawn from Safe Storage', 'success');
    }
}

// ==================== LEVELING TABLE ====================

export function showLevelingTable() {
    let modal = document.getElementById('leveling-table-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'leveling-table-modal';
        modal.className = 'fixed inset-0 z-[6000] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm';
        document.body.appendChild(modal);
    }

    let levelRows = '';
    for (let l = 1; l <= 50; l++) {
        const xpNeeded = 500 * l * l;
        levelRows += `
            <tr class="border-b border-gray-700 hover:bg-gray-800/50">
                <td class="p-2 text-center text-gray-400">${l}</td>
                <td class="p-2 text-right text-yellow-400 font-mono">${xpNeeded.toLocaleString()} XP</td>
            </tr>
        `;
    }

    import('../player/index.js').then(({ getStaticMonsters }) => {
        const monsters = getStaticMonsters();

        const groups = {};
        monsters.forEach(m => {
            const key = `${m.name}|${m.level}|${m.type}`;
            if (!groups[key]) {
                groups[key] = {
                    name: m.name,
                    level: m.level,
                    type: m.type,
                    icon: m.icon,
                    xp: m.xpReward,
                    count: 0
                };
            }
            groups[key].count++;
        });

        const sortedGroups = Object.values(groups).sort((a, b) => a.level - b.level);

        let monsterRows = '';
        sortedGroups.forEach(g => {
            monsterRows += `
                <tr class="border-b border-gray-700 hover:bg-gray-800/50">
                    <td class="p-2 flex items-center gap-2">
                        <span class="text-xl">${g.icon}</span>
                        <div>
                            <div class="text-xs font-bold text-gray-300">${g.name}</div>
                            <div class="text-[10px] text-gray-500">Lv.${g.level}</div>
                        </div>
                    </td>
                    <td class="p-2 text-right text-green-400 font-mono">+${g.xp} XP</td>
                    <td class="p-2 text-right text-gray-500 text-xs">x${g.count}</td>
                </tr>
            `;
        });

        modal.innerHTML = `
            <div class="menu-panel rounded-2xl p-0 w-full max-w-4xl h-[80vh] flex flex-col bg-gray-900 border border-indigo-500/30 shadow-2xl overflow-hidden">
                <!-- Header -->
                <div class="p-4 border-b border-indigo-900/50 flex justify-between items-center bg-gray-800/50">
                    <h2 class="text-xl font-bold rpg-font text-indigo-300 flex items-center gap-2">
                        <span>📊</span> Leveling & XP Table
                    </h2>
                    <button data-action="close-leveling-table" class="text-gray-400 hover:text-white text-2xl">&times;</button>
                </div>

                <!-- Content -->
                <div class="flex-1 flex overflow-hidden">
                    <!-- Left: Level Table -->
                    <div class="w-1/3 border-r border-indigo-900/50 flex flex-col bg-black/20">
                        <div class="p-2 bg-indigo-900/20 text-xs font-bold text-indigo-300 uppercase tracking-widest text-center">
                            XP Required for Next Lvl
                        </div>
                        <div class="flex-1 overflow-y-auto">
                            <table class="w-full text-sm">
                                <thead class="text-xs text-gray-500 bg-black/40 sticky top-0">
                                    <tr>
                                        <th class="p-2 text-center">Lvl</th>
                                        <th class="p-2 text-right">XP Needed</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${levelRows}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    <!-- Right: Monsters Table -->
                    <div class="flex-1 flex flex-col">
                        <div class="p-2 bg-green-900/20 text-xs font-bold text-green-300 uppercase tracking-widest text-center">
                            Current Map XP Rewards
                        </div>
                        <div class="flex-1 overflow-y-auto">
                            <table class="w-full text-sm">
                                <thead class="text-xs text-gray-500 bg-black/40 sticky top-0">
                                    <tr>
                                        <th class="p-2 text-left">Entity</th>
                                        <th class="p-2 text-right">XP Reward</th>
                                        <th class="p-2 text-right">Count</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${monsterRows || '<tr><td colspan="3" class="p-4 text-center text-gray-500">No monsters found on map.</td></tr>'}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            </div>
        `;

        modal.classList.remove('hidden');
    });
};

export function showVaultDialog(poi) {
    const dialog = document.getElementById('storage-dialog');
    if (!dialog) {
        createStorageDialog();
    }

    const titleEl = document.getElementById('storage-title');
    if (titleEl) {
        titleEl.innerHTML = `📦 ${poi.name || 'Ancient Vault'}`;
    }

    document.getElementById('storage-dialog').classList.remove('hidden');
    renderStorage();
}

// Click delegated handler for modal actions
document.addEventListener('click', (e) => {
    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;

    const action = actionEl.dataset.action;
    if (action === 'show-item-details') {
        showItemDetails(actionEl.dataset.itemId, actionEl.dataset.itemType);
    } else if (action === 'equip-item') {
        equipItem(actionEl.dataset.itemId, actionEl.dataset.slot);
    } else if (action === 'use-item') {
        useItem(actionEl.dataset.itemId);
    } else if (action === 'close-item-modal') {
        closeItemModal();
    } else if (action === 'close-storage') {
        closeStorage();
    } else if (action === 'deposit-gold') {
        depositGold();
    } else if (action === 'withdraw-gold') {
        withdrawGold();
    } else if (action === 'move-item-to-storage') {
        moveItemToStorage(parseInt(actionEl.dataset.index));
    } else if (action === 'retrieve-item-from-storage') {
        retrieveItemFromStorage(parseInt(actionEl.dataset.index));
    } else if (action === 'handle-equip-slot') {
        handleEquipSlot(actionEl.dataset.slotType);
    } else if (action === 'filter-inventory') {
        filterInventory(actionEl.dataset.filter);
    } else if (action === 'close-leveling-table') {
        const modal = document.getElementById('leveling-table-modal');
        if (modal) modal.classList.add('hidden');
    }
});
