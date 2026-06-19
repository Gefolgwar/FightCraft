// player-controls.js — Joystick, movement, character switching, arenas
import {
  gameState,
} from "../player/index.js";
import { showNotification, addEventLog, updateDistrictHUD } from "../ui/index.js";
import { checkAndFetchPOIs } from "./poi-render.js";
import { checkDiscovery } from "../core/discovery-service.js";
import { updateFog } from "./fog.js";
import { toggleDistrictVisibility } from "./districts.js";
import {
  map, playerMarker, playerRangeCircle, otherPlayerMarkers,
  getDistance, getPlayerCity, updateDebugCoords, _syncPositionToRTDB,
  setPlayerMarker, setPlayerRangeCircle,
  setCurrentCityId, setLastPlayerPos, getLastPlayerPos,
  setLastFetchedPos, getLastFetchedPos,
  getArenaLayers, setArenaLayer, deleteArenaLayer,
} from "./map-init.js";
import { renderStaticMonsters } from "./monster-markers.js";
import { bus } from "../core/event-bus.js";

// ==================== JOYSTICK CONTROLS ====================

export function initJoystick() {
  const container = document.getElementById("joystick-container");
  const knob = document.getElementById("joystick-knob");
  if (!container || !knob) return;

  let active = false,
    interval = null;
  let dir = { x: 0, y: 0 };

  function move(cx, cy) {
    const rect = container.getBoundingClientRect();
    let dx = cx - rect.left - 60,
      dy = cy - rect.top - 60;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > 35) {
      dx = (dx / dist) * 35;
      dy = (dy / dist) * 35;
    }
    knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    dir = { x: dx / 35, y: -dy / 35 };
  }

  function end() {
    active = false;
    knob.style.transform = "translate(-50%, -50%)";
    dir = { x: 0, y: 0 };
    if (interval) {
      clearInterval(interval);
      interval = null;
    }
  }

  function start(e) {
    if (!gameState.debug.enabled) return;
    active = true;
    const t = e.touches ? e.touches[0] : e;
    move(t.clientX, t.clientY);
    if (!interval) {
      interval = setInterval(() => {
        if (active && (dir.x || dir.y)) {
          const speed = 0.00005 * gameState.debug.moveSpeed;
          updatePlayerPosition(
            gameState.player.position.lat + dir.y * speed,
            gameState.player.position.lng + dir.x * speed,
          );
        }
      }, 50);
    }
  }

  knob.addEventListener("mousedown", start);
  knob.addEventListener("touchstart", start, { passive: true });
  document.addEventListener("mousemove", (e) => {
    if (active) move(e.clientX, e.clientY);
  });
  document.addEventListener(
    "touchmove",
    (e) => {
      if (active && e.touches[0])
        move(e.touches[0].clientX, e.touches[0].clientY);
    },
    { passive: true },
  );
  document.addEventListener("mouseup", end);
  document.addEventListener("touchend", end);
}

// ==================== PLAYER MOVEMENT ====================

export function updatePlayerPosition(lat, lng) {
  const oldCity = getPlayerCity();
  const lastPlayerPos = getLastPlayerPos();
  const oldPos = gameState.player.position
    ? { ...gameState.player.position }
    : { lat: 0, lng: 0 };

  if (lastPlayerPos) {
    const dist = getDistance(lastPlayerPos.lat, lastPlayerPos.lng, lat, lng);
    gameState.quests.distanceTraveled += dist;

    if (dist > 10) {
      addEventLog(`Movement: ${Math.floor(dist)}m`, "move");
    }
  }
  setLastPlayerPos({ lat, lng });

  // Update GameState position (always current controlled char)
  const newPos = { lat, lng };
  gameState.player.position = newPos;
  gameState.position = newPos;

  // 100km Proximity logic: if player moved > 5km from last fetched position, reload objects
  const lastFetchedPos = getLastFetchedPos();
  if (!lastFetchedPos) {
    setLastFetchedPos({ lat, lng });
  } else if (window.turf) {
    const from = window.turf.point([lastFetchedPos.lng, lastFetchedPos.lat]);
    const to = window.turf.point([lng, lat]);
    const distKm = window.turf.distance(from, to, { units: "kilometers" });

    if (distKm >= 5) {
      console.log(
        `🌍 Player moved ${distKm.toFixed(1)}km, triggering updateVisibility()`,
      );
      setLastFetchedPos({ lat, lng });
      import('./map-init.js').then(({ updateVisibility }) => {
        updateVisibility();
      });
    }
  }

  // Always update playerMarker and playerRangeCircle
  if (playerMarker) playerMarker.setLatLng([lat, lng]);
  if (playerRangeCircle) playerRangeCircle.setLatLng([lat, lng]);

  // Move camera
  if (map) {
    map.setView([lat, lng], map.getZoom(), { animate: false });
  }

  updateFog();
  updateDebugCoords();

  // Check if city changed
  const newCity = getPlayerCity();
  const oldCityId = oldCity ? oldCity.id : null;
  const newCityId = newCity ? newCity.id : null;

  if (oldCityId !== newCityId) {
    console.log(`🔄 City change: ${oldCityId} → ${newCityId}`);
    renderStaticMonsters(true);
  }

  // --- DISTRICT UPDATE ---
  import("./districts.js").then(({ getDistrictByCoords }) => {
    const district = getDistrictByCoords(lat, lng);
    const oldDistrict = gameState.currentDistrict;

    if (district && (!oldDistrict || oldDistrict.id !== district.id)) {
      console.log(`📍 Entered District: ${district.name}`);
      gameState.currentDistrict = district;
      showNotification(`📍 Entering ${district.name}`, "info");
      updateDistrictHUD();
    } else if (!district && oldDistrict) {
      console.log(`📍 Left District: ${oldDistrict.name}`);
      gameState.currentDistrict = null;
      updateDistrictHUD();
    }
  });

  // ── H3 Discovery Trigger ────────────────────────────────────
  checkDiscovery(lat, lng)
    .then((newCastles) => {
      if (newCastles && newCastles.length > 0) {
        console.log(`🏰 Discovered ${newCastles.length} new castle(s)!`);
        showNotification(
          `🏰 Discovered ${newCastles.length} new landmark(s)!`,
          "success",
        );
      }
    })
    .catch((err) => console.warn("Discovery check failed:", err));

  // Check for new POIs (Castles/Shops)
  checkAndFetchPOIs();

  // Arena boundary check during combat
  if (gameState.combat && gameState.combat.arena) {
    import("../combat/index.js").then(({ checkArenaBoundary }) => {
      checkArenaBoundary(lat, lng);
    });
  }

  // LIVE MOVEMENT SYNC (RTDB — Leading + Trailing throttle)
  _syncPositionToRTDB(lat, lng);
  bus.emit('map:position-updated', { lat, lng });
}

export function centerOnPlayer() {
  if (map && gameState.player.position) {
    map.setView(
      [gameState.player.position.lat, gameState.player.position.lng],
      16,
    );
  }
}

// ==================== CHARACTER SWITCHING ====================

export function convertPlayerToOtherMarker(playerId, playerName, playerLevel) {
  if (!map || !playerMarker) return;

  const currentPos = playerMarker.getLatLng();

  const icon = L.divIcon({
    html: `
            <div style="text-align: center;">
                <div style="font-size: 24px;">👤</div>
                <div style="font-size: 10px; color: white; text-shadow: 1px 1px 2px black; white-space: nowrap;">
                    ${playerName} (Lv.${playerLevel})
                </div>
            </div>
        `,
    iconSize: [40, 50],
    iconAnchor: [20, 50],
    className: "other-player-marker",
  });

  const marker = L.marker([currentPos.lat, currentPos.lng], {
    icon: icon,
  }).addTo(map);

  otherPlayerMarkers[playerId] = marker;

  if (playerMarker) {
    playerMarker.remove();
  }
  if (playerRangeCircle) {
    playerRangeCircle.remove();
  }

  console.log(
    `✅ Converted player marker to other player: ${playerName} at`,
    currentPos,
  );
}

export function createPlayerMarkerAt(lat, lng) {
  if (!map) return;

  if (playerMarker) {
    playerMarker.remove();
  }
  if (playerRangeCircle) {
    playerRangeCircle.remove();
  }

  const icon = L.divIcon({
    html: `
            <div style="text-align: center;">
                <div style="font-size: 24px;">😊</div>
                <div style="font-size: 10px; color: yellow; text-shadow: 1px 1px 2px black; white-space: nowrap;">
                    You
                </div>
            </div>
        `,
    iconSize: [40, 50],
    iconAnchor: [20, 50],
    className: "player-marker",
  });

  setPlayerMarker(L.marker([lat, lng], {
    icon: icon,
    draggable: !!gameState.debug?.enabled,
  }).addTo(map));

  setPlayerRangeCircle(L.circle([lat, lng], {
    radius: gameState.player.interactionRadius || 25,
    className: "player-range",
    color: "#8b5cf6",
    fillColor: "#8b5cf6",
    fillOpacity: 0.1,
    weight: 3,
    dashArray: "10, 10",
  }).addTo(map));

  // Add drag event if debug mode
  if (gameState.debug?.enabled) {
    import('./map-init.js').then(({ playerMarker: pm }) => {
      pm.on("dragend", function (e) {
        const newPos = e.target.getLatLng();
        updatePlayerPosition(newPos.lat, newPos.lng);
      });
    });
  }

  console.log(
    `✅ Created player marker at: ${lat.toFixed(4)}, ${lng.toFixed(4)}`,
  );
}

export function restorePlayerMarker(
  originalLat,
  originalLng,
  controlledPlayerId,
) {
  if (!map) return;

  if (controlledPlayerId && otherPlayerMarkers[controlledPlayerId]) {
    otherPlayerMarkers[controlledPlayerId].remove();
    delete otherPlayerMarkers[controlledPlayerId];
    console.log(
      `✅ Removed other player marker: ${controlledPlayerId.substring(0, 12)}`,
    );
  }

  createPlayerMarkerAt(originalLat, originalLng);

  import('./map-init.js').then(({ playerRangeCircle: prc }) => {
    if (prc) {
      prc.setLatLng([originalLat, originalLng]);
    }
  });

  console.log(
    `✅ Restored player marker at: ${originalLat.toFixed(4)}, ${originalLng.toFixed(4)}`,
  );
}

// ==================== PLAYER INTERACTION ====================

export async function onPlayerAction(action, targetId, charOrUserId, name) {
  if (action === "challenge") {
    const marker = otherPlayerMarkers[charOrUserId];
    const targetGroupId = marker?.options?.playerData?.groupId;
    if (targetGroupId && targetGroupId === gameState.currentGroup?.id) {
      showNotification("❌ Cannot attack a group member!", "error");
      return;
    }
    const { createBattleRequest } =
      await import("../firebase/index.js");
    showNotification(`⚔️ Sending challenge to ${name}...`, "info");
    await createBattleRequest(targetId, charOrUserId);
  } else if (action === "group") {
    const marker = otherPlayerMarkers[charOrUserId];
    const targetGroupId = marker?.options?.playerData?.groupId;
    if (targetGroupId && targetGroupId === gameState.currentGroup?.id) {
      showNotification("❌ Player is already in your group!", "error");
      return;
    }
    const { invitePlayerToGroup } = await import("../combat/index.js");
    if (invitePlayerToGroup) {
      invitePlayerToGroup(charOrUserId);
      showNotification(`👥 Inviting ${name} to group...`, "info");
    }
  }
}

// Delegated click handler for map/navigation actions
document.addEventListener('click', (e) => {
  const actionEl = e.target.closest('[data-action]');
  if (!actionEl) return;

  const action = actionEl.dataset.action;
  if (action === 'center-player') {
    centerOnPlayer();
  } else if (action === 'toggle-district-visibility') {
    toggleDistrictVisibility();
  }
});

// ==================== ARENA RENDERING ====================

export function renderArena(arenaId, center, radius) {
  if (!map) return;
  removeArenaFromMap(arenaId);

  const arenaCircle = L.circle([center.lat, center.lng], {
    radius: radius,
    className: "arena-circle",
    color: "#ef4444",
    weight: 3,
    fillColor: "#ef4444",
    fillOpacity: 0.08,
    dashArray: "8, 4",
    interactive: false,
  }).addTo(map);

  setArenaLayer(arenaId, arenaCircle);
}

export function removeArenaFromMap(arenaId) {
  const arenaLayers = getArenaLayers();
  if (arenaLayers[arenaId]) {
    arenaLayers[arenaId].remove();
    deleteArenaLayer(arenaId);
  }
}

export function isInsideArena(lat, lng, arenaCenter, arenaRadius) {
  const dist = getDistance(lat, lng, arenaCenter.lat, arenaCenter.lng);
  return dist <= arenaRadius;
}

export function updateArenas(arenasData) {
  const arenaLayers = getArenaLayers();

  // Remove disappeared arenas
  Object.keys(arenaLayers).forEach((id) => {
    if (!arenasData[id]) {
      removeArenaFromMap(id);
    }
  });

  // Add/update arenas + Garbage Collection
  Object.entries(arenasData).forEach(([id, arena]) => {
    const participants = arena.participants || [];
    const ageMs = Date.now() - (arena.startedAt || 0);
    let shouldCleanUp = false;

    if (participants.length === 0 && ageMs > 60000) {
      shouldCleanUp = true;
    }

    if (!shouldCleanUp && window._livePlayers && participants.length > 0) {
      let bothFoundAndNotInCombat = true;

      participants.forEach((pid) => {
        const p = window._livePlayers.find((player) => player.id === pid);
        if (p && p.status === "in_combat") {
          bothFoundAndNotInCombat = false;
        }
      });

      if ((bothFoundAndNotInCombat && ageMs > 10000) || ageMs > 3600000) {
        shouldCleanUp = true;
      }
    }

    if (shouldCleanUp) {
      console.log(`🧹 Garbage collecting stale arena: ${id}`);
      import("../firebase/index.js").then(({ removeArenaRTDB }) => {
        removeArenaRTDB(id);
      });
      return;
    }

    if (!arenaLayers[id] && arena.center) {
      renderArena(id, arena.center, arena.radius || 50);
    }
  });
}
