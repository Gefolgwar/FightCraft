import { gameState } from './game-state.js';
import { bus } from '../core/event-bus.js';

export function updateEquipment(slot, itemId) {
    gameState.equipment[slot] = itemId;
    if (window.triggerSave) window.triggerSave();
    bus.emit('player:inventory-changed', { equipment: gameState.equipment, inventory: gameState.inventory });
}

export function addToInventory(item) {
    gameState.inventory.push(item);
    if (window.triggerSave) window.triggerSave();
    bus.emit('player:inventory-changed', { equipment: gameState.equipment, inventory: gameState.inventory });
}

export function removeFromInventory(index) {
    gameState.inventory.splice(index, 1);
    if (window.triggerSave) window.triggerSave();
    bus.emit('player:inventory-changed', { equipment: gameState.equipment, inventory: gameState.inventory });
}

export function equipItem(itemId, slot) {
    if (gameState.equipment[slot]) {
        gameState.inventory.push({ id: gameState.equipment[slot], quantity: 1 });
    }
    const idx = gameState.inventory.findIndex(i => i.id === itemId);
    if (idx !== -1) gameState.inventory.splice(idx, 1);
    gameState.equipment[slot] = itemId;
    bus.emit('player:inventory-changed', { equipment: gameState.equipment, inventory: gameState.inventory });
}

export function unequipItem(slot) {
    const itemId = gameState.equipment[slot];
    if (!itemId) return null;
    gameState.inventory.push({ id: itemId, quantity: 1 });
    gameState.equipment[slot] = null;
    bus.emit('player:inventory-changed', { equipment: gameState.equipment, inventory: gameState.inventory });
    return itemId;
}

