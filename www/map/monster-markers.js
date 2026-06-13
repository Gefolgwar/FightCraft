// monster-markers.js — H3 procedural + static (legacy) monster rendering
import {
  gameState,
  getStaticMonsters,
} from "../core/gameState.js";
import { showNotification } from "../auth-ui/ui-controller.js";
import {
  map, monsterMarkers, monsterCluster, canvasMonsterLayer,
  proceduralMonsters, defeatedMonsterIds, validTerritoryCells,
  loadedH3Cells, _loadedObjectIds, DEFEATED_COOLDOWN_MS, _h3Spatial,
  getDistance, getPlayerCity, _loadH3Modules, _gameClusterIcon,
  setMonsterMarkers, setMonsterCluster, setCurrentCityId,
  setLoadedH3Cells, setDefeatedMonsterIdsInternal,
} from "./map-init.js";

// ==================== H3 PROCEDURAL MONSTER SYSTEM ====================

export function handleCanvasMonsterClick(entity) {
  const monster = proceduralMonsters.get(entity.id);
  if (!monster) return;

  if (entity.inactive) {
    showNotification("⏳ Monster is resting", "warning");
    return;
  }

  const dist = getDistance(
    gameState.player.position.lat,
    gameState.player.position.lng,
    monster.lat,
    monster.lng,
  );

  if (dist <= gameState.player.interactionRadius) {
    if (gameState.currentGroup && window.startGroupCombat) {
      window.startGroupCombat(monster, true);
    } else if (window.showPreCombatDialog) {
      window.showPreCombatDialog(monster, true);
    } else {
      window.startCombat(monster, true);
    }
  } else {
    showNotification("❌ Get closer!", "warning");
  }
}

export async function loadProceduralMonsters() {
  if (!canvasMonsterLayer || !map) return;

  const loaded = await _loadH3Modules();
  if (!loaded) return;

  // Re-read lazy-loaded module refs via live binding
  const { _h3Spatial: h3Mod, _proceduralEngine: procMod } = await import('./map-init.js');
  const { adaptiveResolution, getViewportCells, H3_RES_ENTITY, latLngToH3 } = h3Mod;
  const { getMonstersForViewport } = procMod;

  const bounds = map.getBounds();
  const zoom = map.getZoom();
  const resolution = adaptiveResolution(zoom);

  if (resolution < 6) {
    canvasMonsterLayer.clearAll();
    return;
  }

  const cells = getViewportCells(
    {
      north: bounds.getNorth(),
      south: bounds.getSouth(),
      east: bounds.getEast(),
      west: bounds.getWest(),
    },
    H3_RES_ENTITY,
  );

  const monsters = getMonstersForViewport(cells, defeatedMonsterIds);

  proceduralMonsters.clear();
  const canvasEntities = [];

  const isAdmin = window.gameState?.player?.role === "admin";

  for (const m of monsters) {
    if (!isAdmin) {
      const cell = latLngToH3(m.lat, m.lng, 7);
      if (!validTerritoryCells.has(cell)) continue;
    }

    proceduralMonsters.set(m.id, m);
    canvasEntities.push({
      id: m.id,
      lat: m.lat,
      lng: m.lng,
      icon: m.icon,
      level: m.level,
      name: m.name,
      class: m.class,
      inactive: defeatedMonsterIds.has(m.id),
      data: m,
    });
  }

  canvasMonsterLayer.setEntities(canvasEntities);
  setLoadedH3Cells(new Set(cells));
}

export function markProceduralMonsterDefeated(monsterId) {
  defeatedMonsterIds.add(monsterId);
  const entity = canvasMonsterLayer?.getEntityById(monsterId);
  if (entity) {
    entity.inactive = true;
    canvasMonsterLayer._render();
  }

  // Auto-respawn after cooldown
  setTimeout(() => {
    defeatedMonsterIds.delete(monsterId);
    loadProceduralMonsters();
  }, DEFEATED_COOLDOWN_MS);
}

export function setDefeatedMonsterIds(ids) {
  setDefeatedMonsterIdsInternal(new Set(ids));
  loadProceduralMonsters();
}

export function getLoadedH3Cells() {
  return loadedH3Cells;
}

// ==================== STATIC (LEGACY) MONSTER RENDERING ====================

function isMonsterInactive(monsterId) {
  if (
    gameState.inactiveMonsters[monsterId] &&
    gameState.inactiveMonsters[monsterId] > Date.now()
  ) {
    return true;
  }
  return false;
}

function getMonsterDefeatedState(monster) {
  if (!monster.defeatedAt) return { defeated: false, remainingMs: 0 };
  const elapsed = Date.now() - monster.defeatedAt;
  if (elapsed < DEFEATED_COOLDOWN_MS) {
    return { defeated: true, remainingMs: DEFEATED_COOLDOWN_MS - elapsed };
  }
  return { defeated: false, remainingMs: 0 };
}

export function renderStaticMonsters(force = false, center) {
  if (!map) {
    console.log("⚠️ Map is not initialized!");
    return;
  }

  const staticMonsters = getStaticMonsters();
  if (!staticMonsters || staticMonsters.length === 0) return;

  const renderCenter = center || map.getCenter();
  const city = getPlayerCity();

  setCurrentCityId(city ? city.id : null);
  gameState.currentCityId = city ? city.id : null;

  // Initialize cluster if needed
  if (!monsterCluster) {
    setMonsterCluster(L.markerClusterGroup({
      spiderfyOnMaxZoom: true,
      disableClusteringAtZoom: 16,
      maxClusterRadius: 300,
      chunkedLoading: true,
      chunkInterval: 50,
      chunkDelay: 20,
      animate: false,
      iconCreateFunction: _gameClusterIcon,
    }));
    map.addLayer(monsterCluster);
  }

  // Clear old markers
  monsterCluster.clearLayers();
  setMonsterMarkers([]);
  _loadedObjectIds.clear();

  const isAdmin = gameState.player.role === "admin";
  const playerPos = gameState.player.position;
  const playerPoint = turf.point([playerPos.lng, playerPos.lat]);

  const { latLngToH3 } = _h3Spatial || window.h3Spatial || {};

  const monstersToShow = staticMonsters.filter((m) => {
    if (isAdmin) return true;
    if (!m.lng || !m.lat) return false;

    if (latLngToH3) {
      const cell = latLngToH3(m.lat, m.lng, 7);
      if (!validTerritoryCells.has(cell)) return false;
    }

    const mPoint = turf.point([m.lng, m.lat]);
    const distance = turf.distance(playerPoint, mPoint, {
      units: "kilometers",
    });
    return distance <= 100;
  });

  if (monstersToShow.length === 0) {
    console.warn("⚠️ No monsters found to display!");
    return;
  }

  const markersToAdd = [];
  monstersToShow.forEach((monster) => {
    if (monster.defeated && monster.respawnAt && monster.respawnAt > Date.now())
      return;

    if (
      monster.defeated &&
      monster.respawnAt &&
      monster.respawnAt <= Date.now()
    ) {
      monster.defeated = false;
      monster.respawnAt = null;
    }

    const defState = getMonsterDefeatedState(monster);
    const isInactive = isMonsterInactive(monster.id) || defState.defeated;
    const inactiveClass = isInactive ? "inactive" : "";
    const opacityStyle = isInactive ? "pointer-events: auto;" : "";

    const icon = L.divIcon({
      html: `<div class="monster-marker ${monster.class} ${inactiveClass}" style="${opacityStyle}">
                <span class="monster-icon">${monster.icon}</span>
                <span class="monster-level">Lv.${monster.level}</span>
            </div>`,
      className: "",
      iconSize: [60, 70],
      iconAnchor: [30, 35],
    });

    const marker = L.marker([monster.lat, monster.lng], {
      icon,
      zIndexOffset: 1200,
    });
    marker.monsterId = monster.id;

    let tooltipExtra = "";
    if (defState.defeated) {
      const mins = Math.floor(defState.remainingMs / 60000);
      const secs = Math.floor((defState.remainingMs % 60000) / 1000);
      tooltipExtra = `<div class="text-yellow-400">⏳ ${mins}:${secs.toString().padStart(2, "0")}</div>`;
    }
    marker.bindTooltip(
      `
            <div class="text-xs">
                <div class="font-bold">${monster.name}</div>
                <div>Lv.${monster.level} · ${monster.class}</div>
                ${tooltipExtra}
            </div>
        `,
      { permanent: false, direction: "top" },
    );

    marker.on("click", () => {
      const currentDefState = getMonsterDefeatedState(monster);
      if (isMonsterInactive(monster.id) || currentDefState.defeated) {
        let remaining;
        if (currentDefState.defeated) {
          remaining = Math.ceil(currentDefState.remainingMs / 1000);
        } else {
          remaining = Math.ceil(
            (gameState.inactiveMonsters[monster.id] - Date.now()) / 1000,
          );
        }
        const mins = Math.floor(remaining / 60);
        const secs = remaining % 60;
        showNotification(
          `⏳ Monster is resting: ${mins}:${secs.toString().padStart(2, "0")}`,
          "warning",
        );
        return;
      }

      const dist = getDistance(
        gameState.player.position.lat,
        gameState.player.position.lng,
        monster.lat,
        monster.lng,
      );
      if (dist <= gameState.player.interactionRadius) {
        if (gameState.currentGroup && window.startGroupCombat) {
          window.startGroupCombat(monster, true);
        } else if (window.showPreCombatDialog) {
          window.showPreCombatDialog(monster, true);
        } else {
          window.startCombat(monster, true);
        }
      } else {
        showNotification("❌ Get closer!", "warning");
      }
    });

    markersToAdd.push(marker);
    monsterMarkers.push(marker);
  });

  monsterCluster.addLayers(markersToAdd);
}
