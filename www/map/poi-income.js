import { gameState } from '../core/gameState.js';
import { saveGame } from '../core/app.js';
import { showNotification, updateHUD } from '../auth-ui/ui-controller.js';
import { getDistance } from './map-init.js';
import { renderPOIs } from './poi-render.js';

const INCOME_INTERVAL = 60 * 60 * 1000; // Hourly reward

export function processIncome() {
    const now = Date.now();
    const interactionRadius = gameState.player.interactionRadius || 25;
    const playerPos = gameState.player.position;

    // Initialize list if missing
    if (!gameState.player.capturedCastles) gameState.player.capturedCastles = [];

    // REAL-TIME OCCUPANCY CHECK & ABANDON LOGIC
    const activeCastles = [];
    let abandonedAny = false;

    gameState.player.capturedCastles.forEach(castle => {
        // Correct distance check using lat/lng stored in the castle object
        const dist = getDistance(playerPos.lat, playerPos.lng, castle.lat, castle.lng);

        if (dist > interactionRadius) {
            console.log(`Left castle zone of ${castle.name}. Relinquishing control...`);
            abandonedAny = true;
            import('../firebase/firebase-service.js').then(({ abandonCastle }) => {
                abandonCastle(castle.id);
            });
            showNotification(`Relinquished ${castle.name} (Out of range)`, 'warning');
            addEventLog(`Lost control of ${castle.name} after leaving the zone.`, 'move');
        } else {
            activeCastles.push(castle);
        }
    });

    if (abandonedAny) {
        gameState.player.capturedCastles = activeCastles;
        saveGame();
        renderPOIs(); // Update map markers immediately
    }

    // INCOME TRACKER UI UPDATE
    const tracker = document.getElementById('income-tracker');
    const hasCastles = gameState.player.capturedCastles.length > 0;

    if (!hasCastles) {
        if (tracker) tracker.classList.add('hidden');
        return;
    }

    if (tracker) tracker.classList.remove('hidden');

    if (!gameState.lastIncomeUpdate) gameState.lastIncomeUpdate = now;

    const elapsed = now - gameState.lastIncomeUpdate;
    const progress = Math.min(100, (elapsed / INCOME_INTERVAL) * 100);
    const remainingMs = Math.max(0, INCOME_INTERVAL - elapsed);

    // Update UI elements
    const progBar = document.getElementById('income-progress');
    const timerText = document.getElementById('income-timer');
    const amountText = document.getElementById('income-amount');

    if (progBar) progBar.style.width = `${progress}%`;

    if (timerText) {
        const mins = Math.floor(remainingMs / 60000);
        const secs = Math.floor((remainingMs % 60000) / 1000);
        timerText.innerText = `${mins}:${secs < 10 ? '0' : ''}${secs}`;
    }

    let totalPotentialIncome = 0;
    gameState.player.capturedCastles.forEach(c => totalPotentialIncome += (c.level || 1) * 50);
    if (amountText) amountText.innerText = `+${totalPotentialIncome} Gold`;

    // INCOME PROCESSING (Hourly check for active occupants)
    if (elapsed >= INCOME_INTERVAL) {
        gameState.player.gold += totalPotentialIncome;
        gameState.lastIncomeUpdate = now;

        showNotification(`Collected ${totalPotentialIncome} Gold from occupied castles!`, "success");
        addEventLog(`[Income] Collected ${totalPotentialIncome} Gold from ${gameState.player.capturedCastles.length} castles.`, 'success');

        updateHUD();
        saveGame();

        // Brief pulse effect on payday
        if (tracker) {
            tracker.classList.add('scale-110');
            setTimeout(() => tracker.classList.remove('scale-110'), 500);
        }
    }
}

// Export for global access
window.processIncome = processIncome;
