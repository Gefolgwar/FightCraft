// Init helpers — shared logic extracted from app.js to eliminate duplication
// between init() and startGameWithCharacter()
import { gameState, recalculateStats } from "../player/index.js";
import {
  getCurrentUser,
  isAdmin,
  isModerator,
  subscribeToPlayersRTDB,
  subscribeToWorldMetadata,
  invalidateSpawnedObjectsCache,
  registerPlayerInRTDB,
  fetchSpawnedObjectsOnce,
  getTemplates,
  saveDiscoveredCastle,
} from "../firebase/index.js";
import {
  updateHUD,
  addEventLog,
  updateEventLogDisplay,
  updateAdminPlayersList,
  renderOnlinePlayersList,
} from "../ui/index.js";
import {
  initMap,
  updateOtherPlayers,
  renderStaticMonsters,
  updateVisibility,
  initH3Territory,
} from "../map/index.js";
import { mergeProceduralAndManual } from "../world/index.js";
import { initPvP } from "../combat/index.js";
import { initKingdom } from "../map/kingdom.js";
import { getCitadels } from "../map/territory-service.js";
import { initDiscoveryService } from "./discovery-service.js";
import { startGameLoops } from "./game-loops.js";
import { initSaveSystem } from "../player/save-load.js";
import { initializeDebugMode } from "./debug.js";
import { session } from "./session.js";

let _combatReconnectionChecked = false;

/**
 * Restore BigInt values and ensure base stats exist on gameState.player.
 */
export function restorePlayerDefaults() {
  if (!gameState.player) return;

  gameState.player.xp = BigInt(gameState.player.xp || "0");
  gameState.player.xpToNext = BigInt(gameState.player.xpToNext || "500");

  const stats = ["strength", "agility", "intuition", "vitality", "intellect", "wisdom"];
  stats.forEach((s) => {
    if (gameState.player[s] === undefined) gameState.player[s] = 5;
  });
  if (gameState.player.statPoints === undefined) gameState.player.statPoints = 0;

  const savedDebug = localStorage.getItem("debugModeEnabled");
  if (savedDebug !== null) {
    gameState.debug.enabled = savedDebug === "true";
  }

  if (!gameState.player.role) {
    gameState.player.role = isAdmin() ? "admin" : isModerator() ? "moderator" : "player";
  }
}

/**
 * Load world objects from Firebase cache and render monsters + POIs.
 */
export async function loadAndRenderWorld() {
  const cachedWorld = await fetchSpawnedObjectsOnce();
  if (!cachedWorld || cachedWorld.length === 0) return;

  const manualObjects = cachedWorld.filter((o) => o.isManual === true);
  const proceduralObjects = cachedWorld.filter((o) => !o.isManual);
  const mergedWorld = mergeProceduralAndManual(proceduralObjects, manualObjects);

  const freshMonsters = mergedWorld.filter((o) => o.type === "monster");
  const freshPOIs = mergedWorld.filter(
    (o) => o.type === "shop" || o.type === "castle" || o.type === "vault",
  );

  const { setStaticMonsters } = await import("../player/index.js");
  setStaticMonsters(freshMonsters);
  renderStaticMonsters(true);

  const { addExternalPOIs, renderPOIs } = await import("../map/poi-render.js").catch(() =>
    import("../map/poi.js")
  );
  addExternalPOIs(freshPOIs);
  if (typeof renderPOIs === "function") renderPOIs();
}

/**
 * Subscribe to RTDB players, world metadata, arenas, and init subsystems.
 * Includes combat reconnection logic: if the player's RTDB status shows
 * "in_combat" on first subscription tick, rejoin the active combat.
 */
export async function initSubscriptionsAndSubsystems() {
  subscribeToPlayersRTDB((players) => {
    const currentCharId = session.currentCharacterId || session.currentlyPlayingCharacterId;
    updateOtherPlayers(players);
    renderOnlinePlayersList(players);

    const selfData = players.find((p) => p.id === currentCharId);
    if (selfData) {
      const serverLevel = Number(selfData.level);
      const localLevel = Number(gameState.player.level);
      if (serverLevel > localLevel) {
        gameState.player.level = serverLevel;
        if (selfData.xp) gameState.player.xp = BigInt(selfData.xp);
        gameState.player.xpToNext = BigInt(500 * serverLevel * serverLevel);
        updateHUD();
      }

      // Combat reconnection — runs once per session
      if (!_combatReconnectionChecked) {
        _combatReconnectionChecked = true;
        if (selfData.status === "in_combat" && !gameState.combat) {
          console.log("🔄 Reconnecting to active combat:", selfData.combatId);
          const combatId = selfData.combatId || "";
          if (combatId.startsWith("combat_")) {
            import("../combat/index.js").then((c) => c.joinUnifiedCombat(combatId));
          } else if (combatId.startsWith("arena_-")) {
            const battleId = combatId.replace("arena_", "");
            import("../combat/index.js").then((c) => c.startPvPCombat(battleId));
          } else {
            import("../combat/index.js").then((c) => {
              if (c._cleanupCombatState) c._cleanupCombatState();
            });
          }
        }
      }
    }

    updateAdminPlayersList(players);
  });

  subscribeToWorldMetadata(() => {
    invalidateSpawnedObjectsCache();
    updateVisibility();
  });

  initPvP();
  initKingdom();

  initDiscoveryService({
    saveCastle: async (castle) => saveDiscoveredCastle(castle),
    loadCastles: async () => getCitadels(),
  });

  initH3Territory().catch((e) => console.warn("⚠️ H3 territory init:", e.message));

  const { initGroups } = await import("../combat/index.js");
  initGroups();

  const { subscribeToArenas } = await import("../firebase/index.js");
  subscribeToArenas((arenasData) => {
    import("../map/index.js").then(({ updateArenas }) => updateArenas(arenasData));
  });
}

/**
 * Sync settings toggles and fog UI with gameState.
 */
export function syncSettingsUI() {
  ["sound", "notifications", "fog", "vibration"].forEach((setting) => {
    const toggle = document.getElementById(`${setting}-toggle`);
    if (toggle) {
      if (gameState.settings[setting]) {
        toggle.classList.add("on");
        toggle.classList.remove("off");
      } else {
        toggle.classList.add("off");
        toggle.classList.remove("on");
      }
    }
  });

  if (!gameState.settings.fog) {
    const fogEl = document.getElementById("fog");
    if (fogEl) fogEl.style.display = "none";
  }
}

/**
 * Final UI setup: recalculate stats, update HUD, start loops, show panels.
 */
export function finalizeStartup() {
  const p = recalculateStats();
  if (!p.hp) p.hp = p.maxHp;

  updateHUD();
  initializeDebugMode();
  startGameLoops();
  initSaveSystem();

  const mpPanel = document.getElementById("multiplayer-panel");
  if (mpPanel) mpPanel.classList.remove("hidden");

  updateEventLogDisplay();
}

/**
 * Creates a progress updater bound to loading bar elements.
 */
export function createProgressUpdater() {
  const bar = document.getElementById("loading-bar");
  const status = document.getElementById("loading-status");

  return (phase, percent) => {
    if (bar) bar.style.width = percent + "%";
    if (status) status.textContent = phase;
    console.log(`[INIT] ${percent}% - ${phase}`);
  };
}
