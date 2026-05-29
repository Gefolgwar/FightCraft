import { ITEMS_DB } from '../gameplay/data.js';
import { gameState } from './game-state.js';

export function recalculateStats() {
    const p = gameState.player;

    const effective = {
        strength: p.strength,
        agility: p.agility,
        intuition: p.intuition,
        vitality: p.vitality,
        intellect: p.intellect,
        wisdom: p.wisdom,
        attackBonus: 0,
        defense: 0,
        regenBonus: 0
    };

    if (gameState.equipment) {
        Object.values(gameState.equipment).forEach(itemId => {
            if (itemId && ITEMS_DB[itemId]?.stats) {
                const itemStats = ITEMS_DB[itemId].stats;
                Object.entries(itemStats).forEach(([stat, value]) => {
                    if (effective[stat] !== undefined) {
                        effective[stat] += value;
                    } else {
                        effective[stat] = (effective[stat] || 0) + value;
                    }
                });
            }
        });
    }

    p.maxHp = 100 + (effective.vitality * 10);
    if (p.hp > p.maxHp) p.hp = p.maxHp;

    p.derivedDamage = 5 + (effective.strength * 2) + (effective.attackBonus || 0);

    p.critChance = Number((effective.intuition * 0.5).toFixed(1));

    p.hitChance = Number((80 + (effective.agility * 0.5)).toFixed(1));
    p.dodgeChance = Number((effective.agility * 0.5).toFixed(1));

    const oldRadius = p.interactionRadius;
    p.interactionRadius = 25 + (effective.wisdom * 2);

    p.regenRate = Number((effective.vitality * 0.1 + effective.intellect * 0.2 + effective.regenBonus).toFixed(1));

    p.effective = effective;

    if (oldRadius !== p.interactionRadius) {
        if (window.updatePlayerInteractionRadius) {
            window.updatePlayerInteractionRadius(p.interactionRadius);
        }
    }

    if (window.triggerSave) window.triggerSave();
    return p;
}
