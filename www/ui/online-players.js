// Online Players - multiplayer UI, admin debug panel, player switching
import { gameState, recalculateStats, triggerSave } from '../player/index.js';
import { showNotification, addEventLog } from './notifications.js';
import { updateHUD } from './hud.js';
import { renderInventory } from './modals.js';
import { session } from '../core/session.js';

function saveGame() {
    triggerSave();
}

// ==================== ONLINE PLAYERS LIST ====================

/**
 * Перемикає видимість панелі Online Players
 */
export function toggleOnlinePlayersList() {
    const panel = document.getElementById('online-players-panel');
    if (panel) panel.classList.toggle('hidden');
}

/**
 * Рендер списку онлайн гравців у панель
 * Викликається з RTDB callback в app.js
 * @param {Array} players - масив гравців з subscribeToPlayersRTDB
 */
export function renderOnlinePlayersList(players) {
    const content = document.getElementById('online-players-content');
    const badge = document.getElementById('online-count-badge');
    const panelCount = document.getElementById('online-panel-count');

    if (!content) return;

    const currentCharId = session.currentCharacterId || session.currentlyPlayingCharacterId;

    // Фільтруємо себе зі списку
    const otherPlayers = players.filter(p => p.id !== currentCharId);
    const totalOnline = players.length;

    // Оновлюємо лічильники
    if (badge) badge.textContent = totalOnline;
    if (panelCount) panelCount.textContent = totalOnline;

    if (otherPlayers.length === 0) {
        content.innerHTML = `
            <div class="text-center py-6">
                <div class="text-3xl mb-2">🌍</div>
                <p class="text-gray-500 text-xs">No other players online</p>
                <p class="text-gray-600 text-[10px] mt-1">You're the only hero here!</p>
            </div>`;
        return;
    }

    content.innerHTML = otherPlayers.map(player => {
        const avatar = player.avatar || '🧙';
        const name = player.name || 'Unknown';
        const level = player.level || 1;
        const lat = player.lat ? player.lat.toFixed(4) : '?';
        const lng = player.lng ? player.lng.toFixed(4) : '?';
        const isTest = player.isTestPlayer;

        // Колір бордера залежно від типу гравця
        const borderColor = isTest ? 'border-yellow-600/40' : 'border-cyan-600/30';
        const bgColor = isTest ? 'bg-yellow-900/10' : 'bg-slate-800/50';
        const testBadge = isTest ? '<span class="text-[8px] px-1 py-0.5 bg-yellow-600/30 text-yellow-400 rounded ml-1">BOT</span>' : '';

        return `
        <div class="group ${bgColor} rounded-lg p-2 border ${borderColor} hover:border-cyan-400/50 transition-all cursor-default">
            <div class="flex items-center gap-2">
                <!-- Аватар -->
                <div class="w-9 h-9 rounded-lg bg-gradient-to-br from-purple-700 to-indigo-900 flex items-center justify-center text-lg border border-purple-500/50 shrink-0 shadow-inner">
                    ${avatar}
                </div>
                <!-- Інфо -->
                <div class="flex-1 min-w-0">
                    <div class="flex items-center gap-1">
                        <span class="text-xs font-bold text-white truncate">${name}</span>
                        ${testBadge}
                    </div>
                    <div class="flex items-center gap-2 text-[10px] text-gray-500">
                        <span class="text-purple-400 font-semibold">Lv.${level}</span>
                        <span>📍${lat}, ${lng}</span>
                    </div>
                </div>
                <!-- Кнопки дій -->
                <div class="flex gap-1 opacity-70 group-hover:opacity-100 transition-opacity shrink-0">
                    <button data-action="focus-on-player" data-player-id="${player.id}" data-lat="${player.lat || 0}" data-lng="${player.lng || 0}"
                        class="w-7 h-7 rounded bg-blue-600/30 hover:bg-blue-500/50 flex items-center justify-center text-xs border border-blue-500/30 transition-colors"
                        title="Focus on map">
                        🔍
                    </button>
                    <button data-action="invite-player-to-group" data-player-id="${player.id}"
                        class="w-7 h-7 rounded bg-cyan-600/30 hover:bg-cyan-500/50 flex items-center justify-center text-xs border border-cyan-500/30 transition-colors"
                        title="Invite to group">
                        👥
                    </button>
                    <button data-action="challenge-player" data-player-id="${player.id}" data-player-name="${name}"
                        class="w-7 h-7 rounded bg-red-600/30 hover:bg-red-500/50 flex items-center justify-center text-xs border border-red-500/30 transition-colors"
                        title="Challenge to PvP">
                        ⚔️
                    </button>
                </div>
            </div>
        </div>`;
    }).join('');
}

/**
 * Фокус карти на обраного гравця
 */
export function focusOnPlayer(playerId, lat, lng) {
    if (!lat || !lng) {
        showNotification('Player position unknown', 'warning');
        return;
    }
    // Імпортуємо map функцію щоб перемістити камеру
    import('../map/index.js').then(({ map }) => {
        if (map) {
            map.setView([lat, lng], 18, { animate: true });
            showNotification(`🔍 Focused on player`, 'info');
        }
    });
}

/**
 * Виклик на PvP (stub — делегуємо в pvp.js)
 */
export function challengePlayer(playerId, playerName) {
    import('../combat/index.js').then(({ showPlayerInteractionMenu }) => {
        if (showPlayerInteractionMenu) {
            showPlayerInteractionMenu(null, playerId, playerName, null, null, false);
        } else {
            showNotification(`⚔️ PvP challenge sent to ${playerName}!`, 'warning');
        }
    });
}

// ==================== GROUP INVITE DIALOG ====================

/**
 * Показати діалог запрошення до групи
 */
export function showGroupInviteDialog(groupId, inviterName, groupColor, inviterCharId) {
    let dialog = document.getElementById('group-invite-dialog');
    if (!dialog) {
        dialog = document.createElement('div');
        dialog.id = 'group-invite-dialog';
        dialog.className = 'fixed inset-0 z-[4500] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm';
        document.body.appendChild(dialog);
    }

    dialog.innerHTML = `
        <div class="menu-panel rounded-2xl p-6 w-full max-w-sm text-center border-2 bg-gray-900" style="border-color: #22c55e">
            <div class="text-5xl mb-4">👥</div>
            <h2 class="text-xl font-bold mb-2 text-cyan-400">Group Invite!</h2>
            <p class="text-gray-400 text-sm mb-4">
                <span class="text-white font-bold">${inviterName}</span> invites you to join their group
            </p>
            <div class="w-full h-1 rounded mb-4" style="background: #22c55e"></div>
            <div class="flex gap-3">
                <button data-action="accept-group-invite" data-group-id="${groupId}"
                    class="flex-1 py-3 bg-cyan-600 hover:bg-cyan-500 rounded-lg font-bold transition-all">
                    ✅ Join
                </button>
                <button data-action="decline-group-invite" data-group-id="${groupId}" data-inviter-char-id="${inviterCharId}"
                    class="flex-1 py-3 bg-gray-600 hover:bg-gray-500 rounded-lg font-bold transition-all">
                    ❌ Decline
                </button>
            </div>
        </div>
    `;

    dialog.classList.remove('hidden');
}

// ==================== MULTIPLAYER DEBUG UI ====================

/**
 * Update Multiplayer Debug Panel with current info
 */
export async function updateMultiplayerDebugUI() {
    const { getCurrentUser, getAllPlayersForDebug } = await import('../firebase/index.js');

    const currentUser = getCurrentUser();
    if (!currentUser) {
        document.getElementById('mp-current-uid').textContent = 'Not authenticated';
        return;
    }

    // Update current player info
    const uidEl = document.getElementById('mp-current-uid');
    const posEl = document.getElementById('mp-current-pos');
    const levelEl = document.getElementById('mp-current-level');

    if (uidEl) uidEl.textContent = currentUser.uid.substring(0, 12) + '...';
    if (posEl && gameState.player.position) {
        const lat = gameState.player.position.lat.toFixed(4);
        const lng = gameState.player.position.lng.toFixed(4);
        posEl.textContent = `${lat}, ${lng}`;
    }

    // Controlled Level (use optimistic value if available in cached list)
    if (levelEl) {
        let displayLevel = gameState.player.level;
        if (session.cachedPlayersList) {
            const selfInCache = session.cachedPlayersList.find(p => p.isSelf);
            if (selfInCache) displayLevel = selfInCache.level;
        }
        levelEl.textContent = displayLevel;
    }

    // Update last update time
    const lastUpdateEl = document.getElementById('mp-last-update');
    if (lastUpdateEl) {
        const now = new Date();
        lastUpdateEl.textContent = now.toLocaleTimeString();
    }
}

/**
 * Refresh players list dropdown
 */
export async function refreshPlayersList() {
    const { getAllPlayersForDebug, isAdmin } = await import('../firebase/index.js');
    if (!isAdmin()) return;
    try {
        const players = await getAllPlayersForDebug();
        updateAdminPlayersList(players);
    } catch (error) {
        console.error('Error refreshing players list:', error);
        showNotification('Failed to load players', 'error');
    }
}

/**
 * Update Multi-Admin dropdowns and lists with real-time data
 */
export function updateAdminPlayersList(players) {
    const listEl = document.getElementById('mp-players-list');
    const countEl = document.getElementById('mp-online-count');

    // Also update multiplayer panel on map
    const panelList = document.getElementById('mp-panel-players');
    const panelCount = document.getElementById('mp-panel-count');

    if (!listEl) {
        // Retry once after a delay if UI isn't loaded yet (from ui-loader.js)
        if (!session.adminUiRetry) {
            session.adminUiRetry = true;
            setTimeout(() => updateAdminPlayersList(players), 1000);
        }
        return;
    }
    session.adminUiRetry = false; // Reset on success

    // Store in window for optimistic updates in updateHUD
    session.cachedPlayersList = players;

    // Update timestamp
    const lastUpdateEl = document.getElementById('mp-last-update');
    if (lastUpdateEl) {
        lastUpdateEl.textContent = new Date().toLocaleTimeString('en-GB');
    }

    // Save current selection to restore it after refresh
    const currentSelection = listEl.value;
    const currentPanelSelection = panelList ? panelList.value : null;

    // Clear existing options
    listEl.innerHTML = '';
    if (panelList) panelList.innerHTML = '';

    try {
        // Filter to only show test players as requested
        const testPlayers = players.filter(p => p.isTestPlayer);

        if (testPlayers.length === 0) {
            listEl.innerHTML = '<option disabled>No test players online</option>';
            if (panelList) panelList.innerHTML = '<option disabled>No test players online</option>';
            if (countEl) countEl.textContent = '0';
            if (panelCount) panelCount.textContent = '(0)';
            return;
        }

        // Add test players to both dropdowns
        testPlayers.forEach(player => {
            let marker = '🤖 ';
            if (player.isSelf) {
                marker = '👤 ';
            }

            const text = `${marker}${player.name} (Lv.${player.level})`;

            // Main dropdown
            const option = document.createElement('option');
            option.value = player.id;
            option.textContent = text;
            if (player.isSelf) option.selected = true;
            listEl.appendChild(option);

            // Panel dropdown
            if (panelList) {
                const panelOption = document.createElement('option');
                panelOption.value = player.id;
                panelOption.textContent = text;
                if (player.isSelf) panelOption.selected = true;
                panelList.appendChild(panelOption);
            }
        });

        if (countEl) {
            const onlineCount = testPlayers.length;
            countEl.textContent = onlineCount.toString();
            session.cachedOnlinePlayersCount = onlineCount;
        }

        if (panelCount) {
            panelCount.textContent = `(${testPlayers.length})`;
        }

        // Restore selection
        if (currentSelection) listEl.value = currentSelection;
        if (panelList && currentPanelSelection) panelList.value = currentPanelSelection;

        // Force update of the debug panel stats (like Controlled Level)
        updateMultiplayerDebugUI();
    } catch (error) {
        console.error('Error updating players UI:', error);
    }
}

/**
 * Create a new test player
 */
export async function createTestPlayer() {
    const { createTestPlayer } = await import('../firebase/index.js');

    const newPlayer = await createTestPlayer();
    if (newPlayer) {
        setTimeout(() => {
            if (typeof refreshPlayersList === 'function') refreshPlayersList();
        }, 500);
    }
}

/**
 * Refresh players list (global handler)
 */
/**
 * Delete selected test player
 */
export async function deleteSelectedPlayer() {
    const listEl = document.getElementById('mp-players-list');
    if (!listEl || !listEl.value) {
        showNotification('Select a player to delete', 'warning');
        return;
    }

    const playerId = listEl.value;
    const { deleteTestPlayer, getAllPlayersForDebug, getCurrentUser } = await import('../firebase/index.js');

    const players = await getAllPlayersForDebug();
    const player = players.find(p => p.id === playerId);

    if (!player) {
        showNotification('Player not found', 'error');
        return;
    }

    if (player.isSelf) {
        showNotification('Cannot delete yourself!', 'error');
        return;
    }

    if (!player.isTestPlayer) {
        showNotification('Can only delete test players!', 'error');
        console.warn('Not a test player:', player);
        return;
    }

    const confirmMsg = `Delete test character "${player.name}" (Lv.${player.level})?`;
    if (!confirm(confirmMsg)) {
        return;
    }

    const currentUser = getCurrentUser();
    const ownerUID = currentUser?.uid;

    const success = await deleteTestPlayer(playerId, ownerUID);
    if (success) {
        const { otherPlayerMarkers } = await import('../map/index.js');
        if (otherPlayerMarkers[playerId]) {
            otherPlayerMarkers[playerId].remove();
            delete otherPlayerMarkers[playerId];
            console.log(`🗑️ Removed marker for deleted player: ${playerId}`);
        }

        setTimeout(() => refreshPlayersList(), 500);
    }
}


/**
 * Switch to selected player - FULL CHARACTER CONTROL
 */
export async function switchToPlayer() {
    const listEl = document.getElementById('mp-players-list');
    if (!listEl || !listEl.value) {
        showNotification('Select a player to switch to', 'warning');
        return;
    }

    const playerId = listEl.value;
    const { getAllPlayersForDebug, getCurrentUser, loadPlayerDataById } = await import('../firebase/index.js');
    const { gameState } = await import('../player/index.js');

    const currentUser = getCurrentUser();
    if (currentUser && playerId === currentUser.uid) {
        showNotification('Already controlling this player', 'info');
        return;
    }

    const players = await getAllPlayersForDebug();
    const targetPlayer = players.find(p => p.id === playerId);

    if (!targetPlayer) {
        showNotification('Player not found', 'error');
        return;
    }

    const confirmMsg = `Switch to "${targetPlayer.name}" (Lv.${targetPlayer.level})?\n\nThis will load their character data.`;
    if (!confirm(confirmMsg)) {
        return;
    }

    // BLOCK SAVING (Critical Fix)
    session.isSwitching = true;
    console.log('🔒 Saving blocked (Switching Character)');

    showNotification(`Loading ${targetPlayer.name}...`, 'info');

    // STEP 1: Save current character if first time switching
    if (!session.originalPlayer) {
        try {
            session.originalPlayer = {
                uid: currentUser?.uid,
                characterId: session.currentCharacterId,
                data: structuredClone(gameState)
            };
        } catch (e) {
            session.originalPlayer = {
                uid: currentUser?.uid,
                characterId: session.currentCharacterId,
                data: {
                    player: { ...gameState.player, position: { ...gameState.player.position } },
                    position: { ...gameState.player.position },
                    inventory: [...gameState.inventory],
                    equipment: { ...gameState.equipment },
                    quests: { ...gameState.quests },
                    settings: { ...gameState.settings },
                    debug: { ...gameState.debug }
                }
            };
        }
        console.log('✅ Saved original player:', session.originalPlayer.characterId?.substring(0, 12));
    }

    // STEP 2: SAVE current character to Firebase before switching
    const { saveCharacter } = await import('../firebase/index.js');

    const currentCharId = session.currentlyPlayingCharacterId || session.currentCharacterId;
    const currentPosition = gameState.player.position ? { ...gameState.player.position } : null;
    const currentName = gameState.player.name;

    if (currentCharId && currentUser?.uid) {
        console.log(`💾 Saving ${currentName} [${currentCharId.substring(0, 8)}] before switching...`);

        try {
            await saveCharacter(currentUser.uid, currentCharId, gameState);
            console.log(`✅ ${currentName} saved successfully`);
        } catch (error) {
            console.error('Error saving current player:', error);
        }
    }

    // STEP 3: Add current character to "other players" list (make them visible on map)
    const { otherPlayerMarkers, createPlayerMarker, updatePlayerPosition, updatePlayerMarkerIcon } = await import('../map/index.js');

    const currentAvatar = gameState.player.avatar || '🧙';
    const currentLevel = gameState.player.level || 1;

    if (currentCharId && !otherPlayerMarkers[currentCharId] && currentPosition) {
        otherPlayerMarkers[currentCharId] = createPlayerMarker(
            currentPosition.lat,
            currentPosition.lng,
            currentName,
            currentAvatar,
            currentCharId,
            currentLevel,
            true
        );
        console.log(`✅ Created marker for ${currentName} with avatar ${currentAvatar}`);
    } else if (currentCharId && otherPlayerMarkers[currentCharId]) {
        console.log(`ℹ️ Marker for ${currentName} already exists, skipping creation.`);
    }

    // STEP 3: Load target player data
    const playerData = await loadPlayerDataById(playerId, targetPlayer.userId);

    if (!playerData) {
        showNotification('Failed to load player data', 'error');
        return;
    }

    // STEP 4: Apply target player data to gameState
    const wasInDebug = gameState.debug.enabled;
    gameState.id = playerId;

    if (gameState.player) {
        delete gameState.player.isTestPlayer;
    }

    Object.assign(gameState, playerData);

    if (playerData.player) {
        gameState.player = { ...playerData.player };
    }
    if (playerData.position) {
        gameState.player.position = { ...playerData.position };
    }

    if (wasInDebug) {
        gameState.debug.enabled = true;
    }

    console.log(`📥 Loaded and applied ${targetPlayer.name} data:`);
    console.log(`   Name: ${gameState.player.name}`);
    console.log(`   Avatar: ${gameState.player.avatar}`);
    console.log(`   Debug Mode: ${gameState.debug.enabled ? 'ON' : 'OFF'}`);
    if (gameState.player.position) {
        console.log(`   Position: (${gameState.player.position.lat.toFixed(4)}, ${gameState.player.position.lng.toFixed(4)})`);
    } else {
        console.warn('   Position: UNDEFINED in loaded data');
    }

    if (gameState.player.position) {
        gameState.position = { ...gameState.player.position };
    } else if (gameState.position) {
        gameState.player.position = { ...gameState.position };
    }

    // STEP 5: Update global playing character ID and controlling flag
    session.currentlyPlayingCharacterId = playerId;
    session.controllingPlayer = {
        id: playerId,
        name: targetPlayer.name,
        isTestPlayer: true
    };

    gameState.isTestPlayer = true;

    // STEP 6: Remove target player from "other players" (they're now "you")
    if (otherPlayerMarkers[playerId]) {
        otherPlayerMarkers[playerId].remove();
        delete otherPlayerMarkers[playerId];
        console.log(`✅ Removed marker for ${targetPlayer.name} (now playing as them)`);
    }

    // STEP 7: Update UI
    updateHUD();
    renderInventory();

    // Update avatars in UI
    ['hud-avatar-icon', 'char-avatar-icon', 'inv-avatar-icon'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.textContent = gameState.player.avatar || '🤖';
    });

    if (typeof updatePlayerMarkerIcon === 'function') {
        updatePlayerMarkerIcon(gameState.player.avatar, gameState.player.level, gameState.player.name);
    }

    // STEP 8: Move playerMarker to new character position
    if (updatePlayerPosition && playerData.position) {
        updatePlayerPosition(playerData.position.lat, playerData.position.lng);
    }

    // STEP 9: Show UI indicators
    const badge = document.getElementById('current-character-badge');
    const charNameSpan = document.getElementById('controlled-char-name');
    if (badge && charNameSpan) {
        charNameSpan.textContent = targetPlayer.name;
        badge.classList.remove('hidden');
    }

    const returnBtn = document.getElementById('return-to-self-btn');
    if (returnBtn) {
        returnBtn.classList.remove('hidden');
    }

    addEventLog(`Switched to ${targetPlayer.name}`, 'info');
    showNotification(`✅ Now playing as ${targetPlayer.name}!`, 'success');

    console.log('✅ Character swapped successfully:', {
        name: gameState.player.name,
        level: gameState.player.level,
        position: gameState.player.position
    });

    // UNBLOCK SAVING
    session.isSwitching = false;
    console.log('🔓 Saving unblocked');
}

/**
 * Return to original player
 */
export async function returnToSelf() {
    if (!session.originalPlayer) {
        showNotification('Already controlling yourself', 'info');
        return;
    }

    showNotification('Returning to your character...', 'info');

    const { gameState } = await import('../player/index.js');
    const { otherPlayerMarkers, createPlayerMarker, updatePlayerPosition, updatePlayerMarkerIcon } = await import('../map/index.js');

    // STEP 1: SAVE current character (test player) to Firebase
    const currentCharId = session.currentlyPlayingCharacterId;
    const currentPosition = gameState.player.position;
    const currentName = gameState.player.name;
    const currentAvatar = gameState.player.avatar || '🤖';
    const currentLevel = gameState.player.level || 1;

    if (currentCharId && currentCharId !== session.currentCharacterId) {
        const { saveCharacter, getCurrentUser } = await import('../firebase/index.js');
        const currentUser = getCurrentUser();

        if (currentUser) {
            console.log(`💾 Saving test player ${currentName} position before switching...`);
            try {
                await saveCharacter(currentUser.uid, currentCharId, gameState);
                if (currentPosition) {
                    console.log(`✅ Test player ${currentName} saved at (${currentPosition.lat.toFixed(4)}, ${currentPosition.lng.toFixed(4)})`);
                } else {
                    console.log(`✅ Test player ${currentName} saved (Position UNDEFINED)`);
                }
            } catch (error) {
                console.error('Error saving test player:', error);
            }
        }
    }

    // STEP 2: Add current character (test player) to "other players" list
    if (currentCharId && !otherPlayerMarkers[currentCharId]) {
        otherPlayerMarkers[currentCharId] = createPlayerMarker(
            currentPosition.lat,
            currentPosition.lng,
            currentName,
            currentAvatar,
            currentCharId,
            currentLevel,
            true
        );
        console.log(`✅ Created marker for ${currentName} (returning from them)`);
    }

    // STEP 2: Restore original player data to gameState
    Object.assign(gameState, session.originalPlayer.data);
    gameState.id = session.originalPlayer.characterId || session.currentCharacterId;

    if (gameState.player.position) {
        gameState.position = { ...gameState.player.position };
    }

    gameState.isTestPlayer = false;

    // STEP 3: Restore original character ID and clear controlling flag
    session.currentlyPlayingCharacterId = session.originalPlayer.characterId || session.currentCharacterId;
    session.controllingPlayer = null;

    // STEP 4: Remove original character from "other players" (they're now "you" again)
    const originalCharId = session.originalPlayer.characterId || session.currentCharacterId;
    if (otherPlayerMarkers[originalCharId]) {
        otherPlayerMarkers[originalCharId].remove();
        delete otherPlayerMarkers[originalCharId];
        console.log(`✅ Removed marker for original character (now playing as them again)`);
    }

    // STEP 5: Clear saved state
    const originalName = gameState.player.name;
    session.originalPlayer = null;

    // STEP 6: Update UI
    updateHUD();
    renderInventory();

    ['hud-avatar-icon', 'char-avatar-icon', 'inv-avatar-icon'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.textContent = gameState.player.avatar || '🧙';
    });

    if (typeof updatePlayerMarkerIcon === 'function') {
        updatePlayerMarkerIcon(gameState.player.avatar, gameState.player.level, gameState.player.name);
    }

    const returnBtn = document.getElementById('return-to-self-btn');
    if (returnBtn) {
        returnBtn.classList.add('hidden');
    }

    // STEP 7: Move playerMarker to original character position
    if (updatePlayerPosition && gameState.player.position) {
        updatePlayerPosition(gameState.player.position.lat, gameState.player.position.lng);
    }

    // STEP 8: Hide UI indicators
    const badge = document.getElementById('current-character-badge');
    if (badge) {
        badge.classList.add('hidden');
    }

    addEventLog(`Returned to ${originalName}`, 'info');
    showNotification(`✅ Back to ${originalName}!`, 'success');

    console.log('✅ Returned to original character');
}


/**
 * Show all players on map - center map on all player markers
 */
export async function showAllPlayersOnMap() {
    const { getAllPlayersForDebug } = await import('../firebase/index.js');
    const { map } = await import('../map/index.js');

    try {
        const players = await getAllPlayersForDebug();

        if (players.length === 0) {
            showNotification('No players to show', 'warning');
            return;
        }

        const validPlayers = players.filter(p =>
            p.position &&
            p.position.lat &&
            p.position.lng
        );

        if (validPlayers.length === 0) {
            showNotification('No players with valid positions', 'warning');
            return;
        }

        if (!map) {
            showNotification('Map not initialized', 'error');
            return;
        }

        const L = window.L;
        const bounds = L.latLngBounds(
            validPlayers.map(p => [p.position.lat, p.position.lng])
        );

        map.fitBounds(bounds, {
            padding: [50, 50],
            maxZoom: 15
        });

        showNotification(`Centered on ${validPlayers.length} players`, 'success');
    } catch (error) {
        console.error('Error showing all players:', error);
        showNotification('Failed to center map', 'error');
    }
}

// ==================== MULTIPLAYER PANEL (ON MAP) ====================

/**
 * Toggle multiplayer panel visibility
 */
export function toggleMultiplayerPanel() {
    const content = document.getElementById('mp-panel-content');
    const toggle = document.getElementById('mp-panel-toggle');

    if (!content || !toggle) return;

    if (content.classList.contains('hidden')) {
        content.classList.remove('hidden');
        toggle.textContent = '▼';
    } else {
        content.classList.add('hidden');
        toggle.textContent = '▶';
    }
}

/**
 * View selected player from panel
 */
export function mpPanelViewPlayer() {
    const select = document.getElementById('mp-panel-players');
    if (select && select.value) {
        const mainSelect = document.getElementById('mp-players-list');
        if (mainSelect) {
            mainSelect.value = select.value;
        }
        switchToPlayer();
    }
}

/**
 * Delete selected player from panel
 */
export function mpPanelDeletePlayer() {
    const select = document.getElementById('mp-panel-players');
    if (select && select.value) {
        const mainSelect = document.getElementById('mp-players-list');
        if (mainSelect) {
            mainSelect.value = select.value;
        }
        deleteSelectedPlayer();
    }
}

/**
 * Show all players on map from panel
 */
export function mpPanelShowAll() {
    showAllPlayersOnMap();
}

/**
 * Create test player from panel
 */
export function mpPanelCreate() {
    showNotification("Feature Removed: Test Players", 'warning');
}

// Download Backup Handler
export async function downloadBackup() {
    if (!confirm('Download full database backup (JSON)?')) return;
    try {
        const { getDocs, collection, collectionGroup, query } = await import('https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js');
        const { getDb } = await import('../firebase/index.js');
        const db = getDb();

        const users = [];
        const chars = [];

        console.log('📦 Fetching backup data...');
        const uSnap = await getDocs(collection(db, 'users'));
        uSnap.forEach(d => users.push({ id: d.id, ...d.data() }));

        const cSnap = await getDocs(query(collectionGroup(db, 'characters')));
        cSnap.forEach(d => chars.push({ id: d.id, parent: d.ref.parent.parent?.id, ...d.data() }));

        const backup = { timestamp: new Date().toISOString(), users, characters: chars };
        const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `fightcraft_backup_${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
    } catch (e) {
        console.error(e);
        alert('Backup failed: ' + e.message);
    }
}

document.addEventListener('click', async (event) => {
    const actionEl = event.target.closest('[data-action]');
    if (!actionEl) return;

    const action = actionEl.dataset.action;
    if (action === 'toggle-online-players-list') {
        toggleOnlinePlayersList();
    } else if (action === 'focus-on-player') {
        focusOnPlayer(actionEl.dataset.playerId, Number(actionEl.dataset.lat), Number(actionEl.dataset.lng));
    } else if (action === 'invite-player-to-group') {
        const { invitePlayerToGroup } = await import('../combat/index.js');
        invitePlayerToGroup(actionEl.dataset.playerId);
    } else if (action === 'challenge-player') {
        challengePlayer(actionEl.dataset.playerId, actionEl.dataset.playerName);
    } else if (action === 'accept-group-invite') {
        const { acceptGroupInvite } = await import('../combat/index.js');
        await acceptGroupInvite(actionEl.dataset.groupId);
        document.getElementById('group-invite-dialog')?.classList.add('hidden');
    } else if (action === 'decline-group-invite') {
        const { declineGroupInvite } = await import('../combat/index.js');
        await declineGroupInvite(actionEl.dataset.groupId, actionEl.dataset.inviterCharId);
        document.getElementById('group-invite-dialog')?.classList.add('hidden');
    }
});

console.log('✅ Online Players module loaded');
