import { bus } from '../core/event-bus.js';

export let gameState = {
    player: {
        level: 1,
        xp: BigInt(0),
        xpToNext: BigInt(500),
        gold: 100,
        hp: 100,
        maxHp: 100,
        statPoints: 5,
        strength: 5, agility: 5, intuition: 5,
        vitality: 5, intellect: 5, wisdom: 5,
        regenRate: 0, lastDamageTime: 0,
        position: { lat: 52.484512, lng: 13.449876 },
        interactionRadius: 25,
        pvp: { wins: 0, losses: 0 }
    },
    equipment: { helmet: null, armor: null, shield: null, sword: null, boots: null, gloves: null, belt: null },
    inventory: [],
    monsters: [],
    quests: { monstersKilled: 0, itemsCollected: 0, uniquesKilled: 0, distanceTraveled: 0 },
    combat: null,
    debug: { enabled: false, moveSpeed: 1 },
    settings: { sound: true, notifications: true, fog: true, vibration: true },
    inactiveMonsters: {},
    currentDistrict: null,
    currentGroup: null,
    storage: [],
    storageGold: 0
};

export let staticMonsters = [];
export const STATIC_MONSTER_KEY = 'fightcraft_monsters_cache_v3';

export function setGameState(newState) {
    gameState = { ...gameState, ...newState };
}

export function updatePlayer(updates) {
    gameState.player = { ...gameState.player, ...updates };

    const isOnlyPosition = Object.keys(updates).length === 1 && updates.position;
    if (!isOnlyPosition) {
        bus.emit('player:trigger-save');
    }
}

export function setStaticMonsters(monsters) {
    staticMonsters = monsters;
}

export function getStaticMonsters() {
    return staticMonsters;
}
