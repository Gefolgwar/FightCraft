// Main application initialization — pure init orchestrator.
// Heavy lifting delegated to init-helpers.js and game-loops.js.
import { gameState, recalculateStats } from "../player/index.js";
import { saveGame } from "../player/save-load.js";
import {
  getCurrentUser,
  logout,
  registerPlayerInRTDB,
  fetchSpawnedObjectsOnce,
  getTemplates,
} from "../firebase/index.js";
import {
  showNotification,
  addEventLog,
  refreshSettingsVisibility,
} from "../ui/index.js";
import { initMap } from "../map/index.js";
import { initCharacterSelection } from "../auth/character-selection.js";
import "../combat/index.js";
import { initLogger } from "./logger.js";
import {
  restorePlayerDefaults,
  loadAndRenderWorld,
  initSubscriptionsAndSubsystems,
  syncSettingsUI,
  finalizeStartup,
  createProgressUpdater,
} from "./init-helpers.js";
import { session } from "./session.js";

export { logout };
console.log("✅ app.js module loaded");

// Init logger early to catch all startup logs
initLogger();

// ==================== INITIALIZATION ====================
async function init() {
  const updateProgress = createProgressUpdater();

  updateProgress("Initializing modules...", 5);

  // Initialize character selection (includes Firebase init)
  updateProgress("Connecting to servers...", 10);
  const charResult = await initCharacterSelection();

  if (!charResult) {
    console.log("⏸️ Waiting for character selection...");
    const loadingScreen = document.getElementById("loading-screen");
    if (loadingScreen) loadingScreen.classList.add("hidden");
    return;
  }

  // Character selected - load data
  const { characterId, data } = charResult;
  updateProgress(`Syncing ${data.player.name}...`, 25);

  const user = getCurrentUser();
  session.currentUserId = user?.uid;
  session.currentCharacterId = characterId;
  session.currentlyPlayingCharacterId = characterId;

  Object.assign(gameState, data);
  restorePlayerDefaults();

  const currentUser = getCurrentUser();
  if (currentUser) {
    gameState.player.userName = currentUser.displayName;
  }

  updateProgress("Loading world data...", 40);

  updateProgress("Acquiring location...", 50);
  await acquireGPS(data);

  await registerPlayerInRTDB(
    gameState.player.position.lat,
    gameState.player.position.lng,
  );

  const mapEl = document.getElementById("map");
  if (mapEl) {
    await initMap();
    updateProgress("Spawning monsters...", 80);

    await Promise.all([
      fetchSpawnedObjectsOnce(),
      getTemplates("monster"),
      getTemplates("shop"),
      getTemplates("castle"),
    ]);

    await loadAndRenderWorld();
    await initSubscriptionsAndSubsystems();
  }

  syncSettingsUI();

  updateProgress("Ready!", 100);
  await new Promise((r) => setTimeout(r, 500));

  const loadingScreen = document.getElementById("loading-screen");
  if (loadingScreen) loadingScreen.classList.add("hidden");

  finalizeStartup();

  console.log("✅ Game fully initialized");

  import("./diagnostics.js").then(({ runStartupDiagnostics }) => {
    setTimeout(runStartupDiagnostics, 10000);
  });
}

// ==================== START WITH CHARACTER ====================
export async function startGameWithCharacter(characterId, data) {
  console.log(`🚀 Starting game with: ${data.player.name}`);

  const updateProgress = createProgressUpdater();
  const loadingScreen = document.getElementById("loading-screen");
  if (loadingScreen) loadingScreen.classList.remove("hidden");

  updateProgress("Loading character...", 20);

  const user = getCurrentUser();
  session.currentUserId = user.uid;
  session.currentCharacterId = characterId;

  Object.assign(gameState, data);
  gameState.player = { ...gameState.player, ...data.player };
  gameState.equipment = { ...gameState.equipment, ...data.equipment };
  gameState.inventory = data.inventory || [];
  gameState.position = data.position || { lat: 52.484512, lng: 13.449876 };
  gameState.quests = data.quests || gameState.quests;
  gameState.settings = data.settings || gameState.settings;
  gameState.inactiveMonsters = data.inactiveMonsters || {};

  restorePlayerDefaults();

  if (!gameState.player.position) {
    gameState.player.position = gameState.position;
  }

  updateProgress("Initializing map...", 40);
  await new Promise((r) => setTimeout(r, 200));

  updateProgress("Syncing world data...", 50);
  await Promise.all([
    fetchSpawnedObjectsOnce(),
    getTemplates("monster"),
    getTemplates("shop"),
    getTemplates("castle"),
  ]);

  await registerPlayerInRTDB(
    gameState.player.position.lat,
    gameState.player.position.lng,
  );

  const mapEl = document.getElementById("map");
  if (mapEl) {
    await initMap();
    updateProgress("Spawning monsters...", 80);

    import("../player/index.js").then(({ STATIC_MONSTER_KEY }) => {
      localStorage.removeItem(STATIC_MONSTER_KEY);
    });

    await loadAndRenderWorld();
    await initSubscriptionsAndSubsystems();
  }

  syncSettingsUI();

  updateProgress("Ready!", 100);
  await new Promise((r) => setTimeout(r, 300));

  if (loadingScreen) loadingScreen.classList.add("hidden");

  finalizeStartup();

  if (refreshSettingsVisibility) {
    refreshSettingsVisibility();
  }

  console.log("✅ Game started successfully!");
  showNotification(`Welcome, ${data.player.name}!`, "success");
};

// ==================== GPS ACQUISITION ====================
async function acquireGPS(data) {
  const defaultCoords = { lat: 52.484512, lng: 13.449876 };

  try {
    if ("geolocation" in navigator) {
      const position = await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(
          (pos) => resolve(pos),
          (err) => reject(err),
          { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 },
        );
      });

      gameState.player.position = {
        lat: position.coords.latitude,
        lng: position.coords.longitude,
      };
      addEventLog(
        `GPS acquired: ${position.coords.latitude.toFixed(4)}, ${position.coords.longitude.toFixed(4)}`,
        "success",
      );
    } else {
      throw new Error("Geolocation not supported");
    }
  } catch (error) {
    if (data.position && data.position.lat) {
      console.warn("GPS unavailable, using last known location:", error.message);
      gameState.player.position = data.position;
      addEventLog(`GPS unavailable, using last known location`, "warning");
    } else {
      console.warn("GPS unavailable, using default coordinates (Berlin):", error.message);
      gameState.player.position = defaultCoords;
      addEventLog(`GPS unavailable, using Berlin`, "warning");
    }
  }
}

// ==================== QUEST PROGRESS ====================
export function updateQuestProgress() {}

// Start the game
window.addEventListener("DOMContentLoaded", () => {
  console.log("FightCraft initializing...");
  init();
});
