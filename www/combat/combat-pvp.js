// Combat PvP -- PvP combat execution and round handling
import { gameState } from '../player/index.js';
import { showNotification } from '../auth-ui/ui-controller.js';
import { startCombat, setSelectedAttackZone, setSelectedDefenseZone } from './combat-engine.js';
import { victory, defeat, pvpDraw } from './combat-resolution.js';

// ==================== PVP HANDLERS ====================

export async function startPvPCombat(battleId) {
    console.log("⚔️ Starting PvP Combat for Battle:", battleId);

    // 1. Fetch Battle Data
    const { getBattleRequest, getCharacter, getCurrentUser } = await import('../firebase/firebase-service.js');
    const battleData = await getBattleRequest(battleId);
    if (!battleData) {
        showNotification("❌ Battle data not found!", "error");
        return;
    }

    // 2. Determine Opponent
    const user = getCurrentUser();
    const myUid = user.uid;
    const isAttacker = battleData.attackerId === myUid;
    const opponentId = isAttacker ? battleData.targetId : battleData.attackerId;
    const opponentCharId = isAttacker ? battleData.targetCharId : battleData.attackerCharId;

    console.log(`⚔️ PvP: Opponent identified as ${opponentId} (Char: ${opponentCharId})`);

    // 3. Fetch Opponent Data
    // TRY RTDB FIRST (Public & Fast)
    const { getLivePlayer } = await import('../firebase/firebase-service.js');
    let opponent = await getLivePlayer(opponentCharId);

    if (!opponent) {
        console.warn("⚠️ PvP: Opponent not in RTDB, trying Firestore...");
        opponent = await getCharacter(opponentId, opponentCharId);
    }

    console.log("⚔️ PvP: Fetched Opponent Data:", opponent);

    // Fail-safe if permission denied or missing (Mocking for now to ensure UI opens)
    if (!opponent) {
        console.warn("⚠️ PvP: Could not fetch opponent data (Permission/Missing). Using fallback.");
        opponent = {
            name: "Unknown Player",
            level: 1,
            stats: { strength: 5, agility: 5, vitality: 5, intuition: 5 },
            image: "👤"
        };
    }

    // 4. Convert to "Monster" format
    // 5. Convert to "Monster" format
    // Use derived stats from RTDB if available (exact match), otherwise calc fallback
    const s = opponent.stats || {};

    const pvpEnemy = {
        id: opponentId, // Use UID as ID
        battleId: battleId, // Для використання в спільному arenaId
        name: opponent.name || "Unknown",
        level: opponent.level || 1,
        // Use exact hp from source or fallback
        hp: s.hp !== undefined ? s.hp : (s.maxHp || (100 + ((s.vitality || 5) * 10))),
        maxHp: s.maxHp || (100 + ((s.vitality || 5) * 10)),
        // Use exact damage or calc fallback
        damage: s.derivedDamage || (5 + ((s.strength || 5) * 2)),
        defense: s.effective?.defense || 0,
        critChance: s.critChance || 5,
        hitChance: s.hitChance || 80,
        xpReward: 0,
        goldReward: 0,
        class: opponent.class || 'Player',
        type: 'human',
        icon: opponent.avatar || opponent.image || '👤',
        isPlayer: true, // Flag for PvP logic
        equipment: opponent.equipment || {} // Pass equipment
    };

    // 5. Start Combat
    startCombat(pvpEnemy, true);

    // EXPLICITLY SET PVP FLAG
    gameState.combat.isPvP = true;

    // 6. Initialize Battle Logic
    const { BattleLogic } = await import('./battle-logic.js?v=2');
    const { subscribeToPath } = await import('../firebase/firebase-service.js');

    // Determine Role
    const role = isAttacker ? 'player1' : 'player2';

    console.log(`⚔️ PvP Init: BattleId=${battleId}, Role=${role}`);

    // Init Logic
    gameState.combat.logic = new BattleLogic(battleId, user, role, {
        onWait: (msg) => {
            console.log(`⚔️ PvP Wait: ${msg}`);

            // 1. Status Text under button (Clean, single instance)
            const statusEl = document.getElementById('combat-status');
            if (statusEl) {
                statusEl.innerHTML = `<span class="animate-pulse">⏳ ${msg}</span>`;
            }

            // 2. Disable Button (Visual Feedback)
            const btn = document.getElementById('attack-btn');
            if (btn) {
                btn.disabled = true;
                // Optional: We can keep the button text as Sword to be cleaner,
                // or change it. The user said "under the button", so let's revert the button text change
                // to keep the button looking like a button, and rely on the text below.
                // Reverting button text change for "cleaner" look as requested.
                btn.innerHTML = `⚔️`;
            }

            if (gameState.combat) {
                gameState.combat.isWaiting = true;
            }
            document.querySelectorAll('.combat-zone').forEach(b => b.classList.add('opacity-50', 'pointer-events-none'));
        },
        onRoundResult: (result) => {
            handlePvPRoundResult(result);
        },
        onTimerTick: (time) => {
            const timerEl = document.getElementById('combat-timer');
            if (timerEl) timerEl.textContent = time;
        }
    });

    // Subscribe to Round Updates
    const roundPath = `battles/${battleId}/rounds`;

    gameState.combat.unsub = subscribeToPath(roundPath, (roundsData) => {
        if (!roundsData) return;

        if (!gameState.combat || !gameState.combat.logic) return;

        const logic = gameState.combat.logic;

        // 1. Fast-forward completed rounds (Catch-up)
        let safety = 0;
        while (roundsData[logic.currentRound] && roundsData[logic.currentRound].result && safety < 50) {
            console.log(`⏩ Catching up Round ${logic.currentRound}...`);
            logic.handleRoundUpdate(roundsData[logic.currentRound]);
            safety++;
        }

        // 2. Handle Current/Active Round
        const currentRoundData = roundsData[logic.currentRound];
        if (currentRoundData) {
            logic.handleRoundUpdate(currentRoundData);
        }
    });

    // Create Timer UI
    if (!document.getElementById('combat-timer')) {
        const timer = document.createElement('div');
        timer.id = 'combat-timer';
        timer.className = 'absolute top-2 left-1/2 -translate-x-1/2 text-2xl font-bold text-yellow-500 bg-black/50 px-3 rounded-full border border-yellow-500/30';
        timer.textContent = '20';
        document.getElementById('combat-screen').appendChild(timer);
    }

    // === OPPONENT DISCONNECT DETECTION ===
    // Зберегти battleId в localStorage для реконнекту після рефрешу
    try { localStorage.setItem('activePvPBattleId', battleId); } catch(e) {}

    // Моніторинг онлайн-статусу опонента через RTDB
    let _opponentGraceTimer = null;
    let _opponentDisconnectTime = null;
    const GRACE_PERIOD_MS = 30000; // 30 секунд на реконнект

    const opponentPath = `live_players/${opponentCharId}`;
    const unsubOpponent = subscribeToPath(opponentPath, (opponentData) => {
        if (!gameState.combat || !gameState.combat.isPvP) {
            // Бій вже закінчено — відписатися
            unsubOpponent();
            if (_opponentGraceTimer) clearTimeout(_opponentGraceTimer);
            return;
        }

        if (!opponentData) {
            // Опонент зник з RTDB (disconnect/refresh)
            if (!_opponentDisconnectTime) {
                _opponentDisconnectTime = Date.now();
                console.log(`⚠️ PvP: Opponent disconnected! Grace period: ${GRACE_PERIOD_MS / 1000}s`);
                showNotification(`⏳ Opponent disconnected. Waiting ${GRACE_PERIOD_MS / 1000}s for reconnect...`, 'warning');

                _opponentGraceTimer = setTimeout(() => {
                    // Перевірити чи бій ще активний
                    if (!gameState.combat || !gameState.combat.isPvP) return;

                    console.log(`🏆 PvP: Opponent didn't reconnect. Victory by forfeit!`);
                    showNotification('🏆 Opponent forfeited! Victory!', 'success');

                    // Встановити статус батлу як "fled"
                    import('../firebase/firebase-service.js').then(s => {
                        if (s.updateBattleRequestStatus) {
                            s.updateBattleRequestStatus(battleId, { status: 'fled' });
                        }
                    });

                    victory();
                    try { localStorage.removeItem('activePvPBattleId'); } catch(e) {}
                }, GRACE_PERIOD_MS);
            }
        } else {
            // Опонент повернувся!
            if (_opponentDisconnectTime) {
                const elapsed = Date.now() - _opponentDisconnectTime;
                console.log(`✅ PvP: Opponent reconnected after ${(elapsed / 1000).toFixed(1)}s`);
                showNotification('✅ Opponent reconnected! Battle continues.', 'success');
                _opponentDisconnectTime = null;
                if (_opponentGraceTimer) {
                    clearTimeout(_opponentGraceTimer);
                    _opponentGraceTimer = null;
                }
            }
        }
    });

    // Зберегти unsub для очищення при завершенні бою
    gameState.combat._unsubOpponent = unsubOpponent;
    gameState.combat._opponentGraceTimer = _opponentGraceTimer;
}

function handlePvPRoundResult(result) {
    console.log("⚔️ Round Resolved:", result);

    // Clear Status Text
    const statusEl = document.getElementById('combat-status');
    if (statusEl) statusEl.textContent = '';

    // Enable All Controls
    const attackBtn = document.getElementById('attack-btn');
    if (attackBtn) {
        attackBtn.disabled = false; // Temporarily enable to remove stuck state
        attackBtn.innerHTML = `⚔️`; // Reset Text to Icon
    }
    gameState.combat.isWaiting = false;

    document.querySelectorAll('.combat-zone').forEach(b => b.classList.remove('opacity-50', 'pointer-events-none'));
    document.querySelectorAll('.defense-btn').forEach(b => b.classList.remove('opacity-50', 'pointer-events-none'));

    // Visual Separator to push "Waiting..." up (No longer needed if we removed waiting from log, but good for rounds)
    const logEl = document.getElementById('combat-log');
    if (logEl) {
        logEl.innerHTML += `<div class="my-1 border-t border-gray-700 w-full opacity-30"></div>`;
    }

    // Clear Selection logic
    setSelectedAttackZone(null);
    setSelectedDefenseZone(null);
    document.querySelectorAll('.enemy-zone').forEach(z => z.classList.remove('selected-attack'));
    document.querySelectorAll('.defense-btn').forEach(b => b.classList.remove('selected-defense'));

    // Disable Attack Button until new valid selection
    if (attackBtn) attackBtn.disabled = true;

    // Update HP locally (result should have damage values)
    const { p1_damage, p2_damage } = result;

    const isP1 = gameState.combat.logic.role === 'player1';
    const myDamageTaken = isP1 ? p2_damage : p1_damage; // If I am P1, P2 attacked me
    const enemyDamageTaken = isP1 ? p1_damage : p2_damage; // If I am P1, I attacked P2

    // Apply to UI (Self)
    const playerHpText = document.getElementById('combat-player-hp-text');
    let currentHp = parseInt(playerHpText.textContent.split('/')[0]);
    currentHp = Math.max(0, currentHp - myDamageTaken);
    // Update bar... (omitted for brevity, assume simple update)
    if (currentHp < 0) currentHp = 0;
    const maxHp = parseInt(playerHpText.textContent.split('/')[1]);
    document.getElementById('combat-player-hp').style.width = `${(currentHp / maxHp) * 100}%`;
    playerHpText.textContent = `${currentHp}/${maxHp}`;

    // Apply to UI (Enemy)
    const enemy = gameState.combat.monster;
    enemy.hp = Math.max(0, enemy.hp - enemyDamageTaken);
    document.getElementById('enemy-hp-bar').style.width = `${(enemy.hp / enemy.maxHp) * 100}%`;
    document.getElementById('enemy-hp-text').textContent = `${Math.max(0, Math.round(enemy.hp))}/${enemy.maxHp}`;

    // Logs
    // logEl is already defined above
    logEl.innerHTML += `<p class="text-green-400">⚔️ You dealt ${enemyDamageTaken} damage.</p>`;
    logEl.innerHTML += `<p class="text-red-400">💥 You took ${myDamageTaken} damage.</p>`;
    logEl.scrollTop = logEl.scrollHeight;

    // Check Win/Loss/Draw
    // DRAW перевіряємо ПЕРШИМ — якщо обидва HP <= 0 одночасно
    let isGameOver = false;
    if (enemy.hp <= 0 && currentHp <= 0) {
        pvpDraw();
        isGameOver = true;
    } else if (enemy.hp <= 0) {
        victory();
        isGameOver = true;
    } else if (currentHp <= 0) {
        defeat();
        isGameOver = true;
    }

    return isGameOver;
}
