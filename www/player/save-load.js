import { gameState } from './game-state.js';
import { saveCharacter } from '../firebase/index.js';
import { loadPlayerFromCloud } from '../firebase/index.js';
import { bus } from '../core/event-bus.js';
import { session } from '../core/session.js';

let saveTimeout = null;

export function triggerSave(immediate = false) {
    if (immediate) {
        saveGame();
        return;
    }
    if (saveTimeout) clearTimeout(saveTimeout);
    saveTimeout = setTimeout(() => {
        saveGame();
    }, 5000);
}

export function initSaveSystem() {
    // Listen for save triggers via the event bus
    bus.on('player:trigger-save', (opts) => {
        const immediate = opts?.immediate || false;
        triggerSave(immediate);
    });
}

export async function saveGame() {
    if (session.isSwitching) return;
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
        !!(session.controllingPlayer && session.controllingPlayer.id) ||
        gameState.isTestPlayer === true ||
        gameState.player?.isTestPlayer === true;

    const targetCharId = isTestMode
        ? ((session.controllingPlayer && session.controllingPlayer.id) ||
           (gameState.id && gameState.id !== session.currentCharacterId ? gameState.id : null))
        : session.currentCharacterId;

    if (isTestMode) {
        if (session.currentUserId && targetCharId) {
            saveCharacter(session.currentUserId, targetCharId, data);
        }
    } else {
        localStorage.setItem("fightcraft_v3", JSON.stringify(data));
        if (session.currentUserId && session.currentCharacterId) {
            saveCharacter(session.currentUserId, session.currentCharacterId, data);
        }
    }

    bus.emit('player:save-requested', {
        userId: session.currentUserId,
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
