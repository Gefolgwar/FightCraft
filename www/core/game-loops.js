// Game loops management for FightCraft
import { gameState, recalculateStats } from "./gameState.js";
import { CITY_ANCHORS } from "../gameplay/data.js";
import { subscribeToSpawnedObjects } from "../firebase/firebase-service.js";
import { updateHUD } from "../auth-ui/ui-controller.js";
import { getDistance, processIncome } from "../map/index.js";

let _loopsInterval = null;
let _currentWorldSyncUnsub = null;
let _lastSyncedCityId = null;

/**
 * Regenerates player HP and MP based on stats when out of combat.
 */
export function updateRegeneration() {
  if (gameState.combat) return;
  const now = Date.now();
  if (now - gameState.player.lastDamageTime < 5000) return;

  const p = recalculateStats();
  if (p.hp < p.maxHp && p.regenRate > 0) {
    p.hp = Math.min(p.maxHp, p.hp + p.regenRate);
    updateHUD();
  }
}

/**
 * Syncs the world data from Firebase (spawned objects) based on the closest city.
 */
export function setupWorldSync() {
  const pos = gameState.player.position;
  if (!pos || !pos.lat) return;

  let closest = CITY_ANCHORS[0];
  let minD = Infinity;

  CITY_ANCHORS.forEach((c) => {
    const d = getDistance(pos.lat, pos.lng, c.lat, c.lng);
    if (d < minD) {
      minD = d;
      closest = c;
    }
  });

  // Only re-subscribe if city changed
  if (closest.id === _lastSyncedCityId) return;

  // Unsubscribe from old
  if (_currentWorldSyncUnsub) {
    _currentWorldSyncUnsub();
  }

  _lastSyncedCityId = closest.id;

  _currentWorldSyncUnsub = subscribeToSpawnedObjects(closest.id, (entities) => {
    const monsters = entities.filter((o) => o.type === "monster");
    const pois = entities.filter(
      (o) => o.type === "shop" || o.type === "castle" || o.type === "vault",
    );

    // Sync Monsters
    import("./gameState.js").then(({ setStaticMonsters }) => {
      setStaticMonsters(monsters);
      import("../map/index.js").then(({ renderStaticMonsters }) => {
        renderStaticMonsters(true);
      });
    });

    // Sync Shops/Castles
    import("../map/index.js").then(({ addExternalPOIs }) => {
      addExternalPOIs(pois);
    });
  });
}

/**
 * Starts all periodic game loops (regen, income processing, and world sync updates).
 */
export function startGameLoops() {
  if (_loopsInterval) {
    clearInterval(_loopsInterval);
  }

  _loopsInterval = setInterval(() => {
    updateRegeneration();
    processIncome();
    setupWorldSync(); // Check for city changes periodically
  }, 1000);

  console.log("🎮 Game loops started");
}

/**
 * Stops game loops and unsubscribes from world sync events.
 */
export function stopGameLoops() {
  if (_loopsInterval) {
    clearInterval(_loopsInterval);
    _loopsInterval = null;
    console.log("🎮 Game loops stopped");
  }
  if (_currentWorldSyncUnsub) {
    _currentWorldSyncUnsub();
    _currentWorldSyncUnsub = null;
    _lastSyncedCityId = null;
    console.log("🔌 Unsubscribed from world sync");
  }
}
