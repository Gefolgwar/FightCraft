import { gameState } from './game-state.js';
import { saveCharacter } from '../firebase/firebase-service.js';
import { loadPlayerFromCloud } from '../firebase/firebase-service.js';
import { bus } from '../core/event-bus.js';

let saveTimeout = null;

export function initSaveSystem() {
    window.triggerSave = (immediate = false) => {
        if (immediate) {
            saveGame();
            return;
        }
        if (saveTimeout) clearTimeout(saveTimeout);
        saveTimeout = setTimeout(() => {
            saveGame();
        }, 5000);
    };
}

export async function saveGame() {
    if (window._isSwitching) return;
    const now = Date.now();
    Object.keys(gameState.inactiveMonsters).forEach((id) => {
        if (gameState.inactiveMonsters[id] < now)
            delete gameState.inactiveMonsters[id];
    });

    const data = JSON.parse(
        JSON.stringify({
            ...gameState,
            combat: null,
            player: {
                ...gameState.player,
                xp: gameState.player.xp.toString(),
                xpToNext: gameState.player.xpToNext.toString(),
            },
        }),
    );

    const isTestMode =
        !!(window._controllingPlayer && window._controllingPlayer.id) ||
        gameState.isTestPlayer === true ||
        gameState.player?.isTestPlayer === true;

    const targetCharId = isTestMode
        ? ((window._controllingPlayer && window._controllingPlayer.id) ||
           (gameState.id && gameState.id !== window._currentCharacterId ? gameState.id : null))
        : window._currentCharacterId;

    if (isTestMode) {
        if (window._currentUserId && targetCharId) {
            saveCharacter(window._currentUserId, targetCharId, data);
        }
    } else {
        localStorage.setItem("fightcraft_v3", JSON.stringify(data));
        if (window._currentUserId && window._currentCharacterId) {
            saveCharacter(window._currentUserId, window._currentCharacterId, data);
        }
    }

    bus.emit('player:save-requested', {
        userId: window._currentUserId,
        characterId: targetCharId,
        data: data
    });
}


export async function loadGame() {
    const cloudData = await loadPlayerFromCloud();
    if (cloudData) return cloudData;
    const localSaved = localStorage.getItem("fightcraft_v3");
    return localSaved ? JSON.parse(localSaved) : null;
}

export function restoreBigInts() {
    if (gameState.player) {
        gameState.player.xp = BigInt(gameState.player.xp || "0");
        gameState.player.xpToNext = BigInt(gameState.player.xpToNext || "500");
    }
}
