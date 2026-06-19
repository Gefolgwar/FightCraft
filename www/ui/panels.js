import { gameState, recalculateStats, triggerSave } from '../player/index.js';
import { ITEMS_DB } from '../world/index.js';
import { showNotification } from './notifications.js';
import { updateHUD } from './hud.js';
import { formatBigInt } from './hud.js';
import { updateEquipmentDisplay, updateInventoryStats, renderInventory } from './modals.js';
import { bus } from '../core/event-bus.js';


function saveGame() {
    triggerSave();
}

// ==================== MENU HEADER ====================

function updateMenuHeader(menu) {
    const headerId = `header-info-${menu}`;
    const headerEl = document.getElementById(headerId);

    if (headerEl) {
        const p = recalculateStats();
        const email = p.userName || 'Guest';
        const charName = p.name || 'Unknown';
        const charLevel = p.level || 1;
        const text = `${email} | ${charName} (Lv.${charLevel})`;
        headerEl.textContent = text;
    }
}

// ==================== MENUS ====================

export function openMenu(menuId) {
    const menuMap = {
        'character': 'character-panel',
        'inventory': 'inventory-panel',
        'settings': 'settings-panel',
        'quests': 'quests-panel',
        'statistics': 'statistics-panel'
    };

    const fullMenuId = menuMap[menuId] || menuId;
    const shortName = Object.keys(menuMap).find(key => menuMap[key] === fullMenuId) || menuId.replace('-panel', '');
    updateMenuHeader(shortName);

    const modals = ['character-panel', 'inventory-panel', 'settings-panel', 'quests-panel', 'statistics-panel', 'item-modal'];
    modals.forEach(id => document.getElementById(id)?.classList.add('hidden'));

    const panel = document.getElementById(fullMenuId);
    if (panel) {
        panel.classList.remove('hidden');
        const innerContent = panel.querySelector('.menu-panel');
        if (innerContent) innerContent.classList.remove('hidden');
    }

    if (fullMenuId === 'character-panel') updateCharacterPanel();
    if (fullMenuId === 'inventory-panel') {
        updateEquipmentDisplay();
        updateInventoryStats();
        renderInventory();
    }
    if (fullMenuId === 'settings-panel') {
        refreshSettingsVisibility();
        import('../firebase/index.js').then(({ getCurrentUser }) => {
            const user = getCurrentUser();
            const input = document.getElementById('settings-nickname');
            if (user && input) {
                input.value = user.displayName || '';
            }
        });
    }
    if (fullMenuId === 'statistics-panel') {
        import('../combat/index.js').then(({ switchStatsTab }) => switchStatsTab?.('me'));
    }
}

export function closeMenu() {
    const modals = ['character-panel', 'inventory-panel', 'settings-panel', 'quests-panel', 'statistics-panel', 'item-modal'];
    modals.forEach(id => document.getElementById(id)?.classList.add('hidden'));
}

// ==================== CHARACTER PANEL ====================

function getPlayerStats() {
    const p = gameState.player;

    let s = {
        strength: p.strength,
        agility: p.agility,
        intuition: p.intuition,
        vitality: p.vitality,
        intellect: p.intellect,
        wisdom: p.wisdom,
        attackBonus: 0,
        defense: 0
    };

    if (gameState.equipment) {
        Object.values(gameState.equipment).forEach(id => {
            if (id && ITEMS_DB[id]?.stats) {
                const itemStats = ITEMS_DB[id].stats;
                Object.entries(itemStats).forEach(([stat, value]) => {
                    if (s[stat] !== undefined) {
                        s[stat] += value;
                    } else {
                        s[stat] = value;
                    }
                });
            }
        });
    }

    s.maxHp = 100 + (s.vitality * 10);
    s.attack = Math.floor(5 + (s.strength * 1.5) + s.attackBonus);
    s.defense = Math.floor(s.agility / 2) + s.defense;
    s.regenRate = Math.floor(1 + (s.vitality * 0.2));

    return s;
}

export function updateCharacterPanel() {
    const p = recalculateStats();

    const set = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
    };

    set('char-name-display', p.name || 'Unknown Hero');
    set('char-avatar-icon', p.avatar || '🧙');
    set('char-level', p.level);
    set('char-xp', formatBigInt(p.xp));
    set('char-xp-next', formatBigInt(p.xpToNext));

    const xpFill = document.getElementById('char-xp-fill');
    if (xpFill) {
        const percent = (Number(p.xp) / Number(p.xpToNext)) * 100;
        xpFill.style.width = Math.min(100, percent) + '%';
    }

    set('stat-str', p.strength);
    set('stat-agi', p.agility);
    set('stat-int', p.intuition);
    set('stat-vit', p.vitality);
    set('stat-intl', p.intellect);
    set('stat-wis', p.wisdom);

    set('stat-hp', p.maxHp);
    set('stat-dmg', p.derivedDamage);
    set('stat-def', p.effective.defense || 0);
    set('stat-hit', p.hitChance + '%');
    set('stat-crit', p.critChance + '%');
    set('stat-regen', p.regenRate);

    set('stat-dodge', p.dodgeChance + '%');
    set('stat-range', p.interactionRadius + 'm');

    set('stats-hp', p.maxHp);
    set('stats-dmg', p.derivedDamage);
    set('stats-def', p.effective.defense || 0);
    set('stats-hit', p.hitChance + '%');
    set('stats-crit', p.critChance + '%');
    set('stats-regen', p.regenRate);
    set('stats-vision', p.interactionRadius + 'm');
    set('stats-dodge', p.dodgeChance + '%');

    const pointsHint = document.getElementById('points-hint');
    const plusBtns = document.querySelectorAll('.stat-plus-btn');

    if (p.statPoints > 0) {
        if (pointsHint) {
            pointsHint.classList.remove('hidden');
            set('points-inline', p.statPoints);
        }
        plusBtns.forEach(btn => btn.classList.remove('hidden'));
    } else {
        if (pointsHint) pointsHint.classList.add('hidden');
        plusBtns.forEach(btn => btn.classList.add('hidden'));
    }
}

export function allocateStat(statName) {
    if (gameState.player.statPoints > 0) {
        gameState.player.statPoints--;
        gameState.player[statName]++;
        recalculateStats();
        updateCharacterPanel();
        updateHUD();
        saveGame();
    }
}

// ==================== SETTINGS ====================

export function toggleSetting(setting) {
    if (!setting || !(setting in gameState.settings)) return;

    gameState.settings[setting] = !gameState.settings[setting];
    updateSettingToggle(setting);

    if (setting === 'fog') {
        const fog = document.getElementById('fog');
        if (fog) fog.style.display = gameState.settings.fog ? 'block' : 'none';
    }

    saveGame();
}

function updateSettingToggle(setting) {
    const toggle = document.getElementById(`${setting}-toggle`);
    if (!toggle) return;

    if (gameState.settings[setting]) {
        toggle.classList.add('on');
        toggle.classList.remove('off');
    } else {
        toggle.classList.add('off');
        toggle.classList.remove('on');
    }
}

function updateSettingsPanel() {
    ['sound', 'notifications', 'fog', 'vibration'].forEach(updateSettingToggle);
}

export async function refreshSettingsVisibility() {
    const { isAdmin, isModerator } = await import('../firebase/index.js');
    const admin = isAdmin();
    const mod = isModerator();

    const settingsAdmin = document.getElementById('admin-only-settings');
    if (settingsAdmin) {
        if (admin || mod) settingsAdmin.classList.remove('hidden');
        else settingsAdmin.classList.add('hidden');
    }

    const advancedAdmin = document.getElementById('debug-advanced-admin');
    if (advancedAdmin) {
        if (admin) advancedAdmin.classList.remove('hidden');
        else advancedAdmin.classList.add('hidden');
    }

    const mpOverlay = document.getElementById('mp-admin-overlay');
    if (mpOverlay) {
        if (admin && gameState.debug.enabled) mpOverlay.classList.remove('hidden');
        else mpOverlay.classList.add('hidden');
    }

    const consoleBtn = document.getElementById('debug-console-btn');
    if (consoleBtn) {
        if (admin && gameState.debug.enabled) consoleBtn.classList.remove('hidden');
        else {
            consoleBtn.classList.add('hidden');
            const panel = document.getElementById('debug-console-panel');
            if (panel) panel.classList.add('hidden');
        }
    }
}

// ==================== NICKNAME ====================

export async function updateNickname() {
    const input = document.getElementById('settings-nickname');
    const newName = input?.value.trim() || '';

    if (!newName || newName.length < 3) {
        showNotification('Name must be 3+ chars', 'warning');
        return;
    }

    showNotification('Updating profile...', 'info');

    try {
        const { updateUserProfile } = await import('../firebase/index.js');
        const success = await updateUserProfile(newName);

        if (success) {
            showNotification('✅ Nickname updated!', 'success');
            gameState.player.name = newName;

            const { playerMarker } = await import('../map/index.js');
            if (playerMarker && playerMarker.getTooltip()) {
                playerMarker.setTooltipContent(`
                    <div class="text-xs">
                        <div class="font-bold">${newName}</div>
                        <div>Lv.${gameState.player.level || 1}</div>
                    </div>
                `);
            }
        } else {
            showNotification('❌ Update failed', 'error');
        }
    } catch (e) {
        console.error(e);
        showNotification('Error updating', 'error');
    }
}

export function toggleJoystick() {
    const joystick = document.getElementById('joystick-container');
    if (joystick) {
        joystick.classList.toggle('hidden');
        showNotification(joystick.classList.contains('hidden') ? '🕹️ Joystick hidden' : '🕹️ Joystick visible', 'info');
    }
}

// Delegated click handler for UI panel/HUD actions
document.addEventListener('click', (e) => {
    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;

    const action = actionEl.dataset.action;
    switch (action) {
        case 'open-menu': {
            openMenu(actionEl.dataset.menu);
            break;
        }
        case 'close-menu': {
            closeMenu();
            break;
        }
        case 'toggle-setting': {
            toggleSetting(actionEl.dataset.setting);
            break;
        }
        case 'toggle-joystick': {
            toggleJoystick();
            break;
        }
        case 'update-nickname': {
            updateNickname();
            break;
        }
        case 'logout': {
            import('../firebase/index.js').then(({ logout }) => logout());
            break;
        }
        case 'open-url': {
            const url = actionEl.dataset.url;
            if (url) window.location.href = url;
            break;
        }
        case 'allocate-stat': {
            allocateStat(actionEl.dataset.stat);
            break;
        }
    }
});

// Subscribe to inventory changes (Event Bus)
bus.on('player:inventory-changed', () => {
    updateEquipmentDisplay();
    updateInventoryStats();
    renderInventory();
});

bus.on('ui:character-panel-refresh', () => {
    updateCharacterPanel();
});

