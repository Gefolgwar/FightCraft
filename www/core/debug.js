// debug.js - Debug & administration functions for FightCraft
import { gameState, recalculateStats } from "./gameState.js";
import { updatePlayerPosition, renderStaticMonsters } from "../map/index.js";
import { showNotification, addEventLog, renderInventory, updateHUD } from "../auth-ui/ui-controller.js";
import { saveGame } from "../player/save-load.js";
import { ITEMS_DB } from "../gameplay/data.js";
import { buildStaticMonsters } from "../gameplay/monsters.js";
import { addXP } from "../player/stats.js";

export async function initializeDebugMode() {
  const { isAdmin, isModerator } =
    await import("../firebase/firebase-service.js");
  const isAuthorized = isAdmin() || isModerator();

  const badge = document.getElementById("debug-badge");
  const panel = document.getElementById("debug-panel");
  const joy = document.getElementById("joystick-container");
  const speed = document.getElementById("speed-control");
  const toggle = document.getElementById("debug-toggle");
  const tools = document.getElementById("debug-options");
  const mpDebug = document.getElementById("mp-debug");
  const consoleBtn = document.getElementById("debug-console-btn");

  // FORCE HIDE for non-authorized users
  if (!isAuthorized) {
    console.log("⛔ Access Denied: Debug Mode restricted to Admins/Mods.");
    gameState.debug.enabled = false;
    if (toggle) toggle.style.display = "none";
  } else {
    if (toggle) toggle.style.display = "flex";
  }

  if (gameState.debug.enabled) {
    if (badge) badge.classList.remove("hidden");
    if (panel) panel.classList.remove("hidden");
    if (joy) joy.classList.remove("hidden");
    if (speed) speed.classList.remove("hidden");
    if (tools) tools.classList.remove("hidden");
    if (mpDebug) mpDebug.classList.remove("hidden");

    const { updateDebugCoords } = await import("../map/index.js");
    updateDebugCoords();

    const currentSpeed = gameState.debug.moveSpeed || 1;
    document.querySelectorAll(".speed-btn").forEach((btn) => {
      if (parseFloat(btn.dataset.speed) === currentSpeed) {
        btn.classList.add("active");
      } else {
        btn.classList.remove("active");
      }
    });

    import("../auth-ui/ui-controller.js").then(
      ({
        refreshPlayersList,
        updateMultiplayerDebugUI,
        refreshSettingsVisibility,
      }) => {
        updateMultiplayerDebugUI();
        refreshPlayersList();
        if (refreshSettingsVisibility) refreshSettingsVisibility();
      },
    );
  } else {
    if (badge) badge.classList.add("hidden");
    if (panel) panel.classList.add("hidden");
    if (joy) joy.classList.add("hidden");
    if (speed) speed.classList.add("hidden");
    if (tools) tools.classList.add("hidden");
    if (mpDebug) mpDebug.classList.add("hidden");
    if (consoleBtn) consoleBtn.classList.add("hidden");
    const consolePanel = document.getElementById("debug-console-panel");
    if (consolePanel) consolePanel.classList.add("hidden");

    if (toggle) {
      toggle.classList.remove("on");
      toggle.classList.add("off");
    }
  }
}

window.toggleDebugMode = function () {
  gameState.debug.enabled = !gameState.debug.enabled;

  initializeDebugMode();

  if (window.refreshSettingsVisibility) {
    window.refreshSettingsVisibility();
  }

  if (gameState.debug.enabled) {
    showNotification("🔧 Debug Mode ON", "warning");

    import("../firebase/firebase-service.js").then(
      ({ loadTestPlayersToMap }) => {
        loadTestPlayersToMap();
      },
    );
  } else {
    showNotification("🔧 Debug Mode OFF", "info");
  }

  localStorage.setItem("debugModeEnabled", gameState.debug.enabled.toString());
  saveGame();
};

window.toggleGameDebug = window.toggleDebugMode;

window.teleportToCoords = function () {
  const latInput = document.getElementById("teleport-lat");
  const lngInput = document.getElementById("teleport-lng");
  const lat = parseFloat(latInput.value);
  const lng = parseFloat(lngInput.value);

  if (isNaN(lat) || isNaN(lng)) {
    showNotification("❌ Invalid coordinates", "error");
    return;
  }

  updatePlayerPosition(lat, lng);
  showNotification(
    `📍 Teleported to ${lat.toFixed(4)}, ${lng.toFixed(4)}`,
    "success",
  );
};

window.resetGame = async function () {
  if (
    confirm(
      "Are you sure you want to reset all progress? This will reset your Level, Stats, Inventory and Gold!",
    )
  ) {
    gameState.player.level = 1;
    gameState.player.xp = 0n;
    gameState.player.xpToNext = 500n;
    gameState.player.gold = 100;
    gameState.player.statPoints = 5;
    gameState.player.strength = 5;
    gameState.player.agility = 5;
    gameState.player.intuition = 5;
    gameState.player.vitality = 5;
    gameState.player.intellect = 5;
    gameState.player.wisdom = 5;

    Object.keys(gameState.equipment).forEach(
      (slot) => (gameState.equipment[slot] = null),
    );

    gameState.inventory = [];
    gameState.quests = {
      monstersKilled: 0,
      itemsCollected: 0,
      uniquesKilled: 0,
      distanceTraveled: 0,
    };

    const stats = recalculateStats();
    gameState.player.hp = stats.maxHp;
    gameState.player.maxHp = stats.maxHp;

    showNotification("♻️ Resetting progress...", "info");

    await saveGame();

    import("./gameState.js").then(({ STATIC_MONSTER_KEY }) => {
      localStorage.removeItem("fightcraft_v3");
      localStorage.removeItem(STATIC_MONSTER_KEY);
      location.reload();
    });
  }
};

window.spawnTestMonsters = function () {
  showNotification("🧪 Regenerating monsters...", "info");
  buildStaticMonsters();
  renderStaticMonsters();
  showNotification("✅ Monsters regenerated!", "success");
};

window.healPlayer = function () {
  const p = recalculateStats();
  p.hp = p.maxHp;

  updateHUD();
  showNotification("❤️ Player fully healed", "success");
};

window.giveTestItems = function () {
  const items = ["ironSword", "leatherArmor", "leatherBoots", "leatherGloves"];
  let addedCount = 0;

  items.forEach((id) => {
    if (ITEMS_DB[id]) {
      gameState.inventory.push({ id, quantity: 1 });
      addedCount++;
      console.log(`✅ Added: ${ITEMS_DB[id].name}`);
    } else {
      console.warn(`❌ Item not found in DB: ${id}`);
    }
  });

  showNotification(`🎁 Added ${addedCount} test items!`, "success");
  addEventLog(`Added ${addedCount} test items to inventory`, "system");

  renderInventory();
  saveGame();
};

window.addTestXP = function () {
  addXP(1000);
};

window.addTestGold = function () {
  gameState.player.gold += 500;
  showNotification("💰 Added 500 Gold", "success");
  updateHUD();
};

window.setMoveSpeed = function (speed) {
  gameState.debug.moveSpeed = speed;
  showNotification(`🏃 Speed: ${speed}x`, "info");

  const buttons = document.querySelectorAll(".speed-btn");
  buttons.forEach((btn) => {
    if (parseFloat(btn.dataset.speed) === speed) {
      btn.classList.add("active");
    } else {
      btn.classList.remove("active");
    }
  });
};
