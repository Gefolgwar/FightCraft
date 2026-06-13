// map-init.js — Map initialization, shared state, utilities
import { gameState, setStaticMonsters } from "../core/gameState.js";
import { CITY_ANCHORS } from "../gameplay/data.js";
import { CanvasEntityLayer } from "./canvas-renderer.js";
import { TerritoryCanvasLayer } from "./territory-canvas.js";

// ==================== MAP STATE ====================
export let map, playerMarker, playerRangeCircle;
export let monsterMarkers = [];
export let monsterCluster;
export let poiCluster;
export let citadelLayerGroup = null;
let currentCityId = null;
let lastPlayerPos = null;

// The strict list of H3 cells that make up the visible citadel territories.
// Used to restrict monsters to strictly inside visible zones.
export const validTerritoryCells = new Set();

export let otherPlayerMarkers = {};
window._otherPlayerMarkers = otherPlayerMarkers; // expose for group proximity checks
let arenaLayers = {}; // Active arena circles on map

// Sync Throttling — Leading + Trailing Edge
// Leading: миттєва відправка першого руху (швидкий відгук)
// Trailing: гарантована відправка ОСТАННЬОЇ позиції (актуальність)
let lastSharedPosSync = 0;
let _pendingSyncPosition = null; // Буфер останньої позиції
let _trailingEdgeTimer = null; // Таймер trailing edge
const POSITION_SYNC_THROTTLE = 2000; // 2 секунди (знижено з 3с для живого відчуття)

// ==================== H3 + CANVAS RENDERING STATE ====================
export let canvasMonsterLayer = null; // CanvasEntityLayer instance
export let loadedH3Cells = new Set(); // Currently loaded H3 cell indices
export let proceduralMonsters = new Map(); // id → monster data for combat lookups
export let defeatedMonsterIds = new Set(); // IDs of defeated procedural monsters
export let territoryCanvasLayer = null; // TerritoryCanvasLayer instance

// Lazy-loaded modules (core/h3-spatial.js, core/procedural-engine.js)
export let _h3Spatial = null;
export let _proceduralEngine = null;
export let _h3Territory = null;
let _lastTerritoryUpdate = 0;
export const TERRITORY_UPDATE_THROTTLE = 3000; // 3 seconds
export let _cityBoundaries = null; // Loaded from world_cities_boundaries.json
export let _zoneCache = new Map(); // cityId -> zone-engine result (cached)

// Optimization: Track loaded IDs to prevent re-fetching
export const _loadedObjectIds = new Set();
export const DEFEATED_COOLDOWN_MS = 30 * 60 * 1000; // 30 minutes

let lastFetchedPos = null;

// ==================== STATE SETTERS ====================
// ES module live bindings: only the declaring module can reassign `let` exports.
// These setters allow sibling modules (markers.js, territory.js) to mutate shared state.

export function setPlayerMarker(m) { playerMarker = m; }
export function setPlayerRangeCircle(c) { playerRangeCircle = c; }
export function setMonsterMarkers(arr) { monsterMarkers = arr; }
export function setMonsterCluster(c) { monsterCluster = c; }
export function setCurrentCityId(id) { currentCityId = id; }
export function setLastPlayerPos(pos) { lastPlayerPos = pos; }
export function getLastPlayerPos() { return lastPlayerPos; }
export function setLastFetchedPos(pos) { lastFetchedPos = pos; }
export function getLastFetchedPos() { return lastFetchedPos; }
export function setLoadedH3Cells(s) { loadedH3Cells = s; }
export function setDefeatedMonsterIdsInternal(s) { defeatedMonsterIds = s; }
export function setCityBoundaries(b) { _cityBoundaries = b; }
export function setLastTerritoryUpdate(t) { _lastTerritoryUpdate = t; }
export function getLastTerritoryUpdate() { return _lastTerritoryUpdate; }
export function getArenaLayers() { return arenaLayers; }
export function setArenaLayer(id, layer) { arenaLayers[id] = layer; }
export function deleteArenaLayer(id) { delete arenaLayers[id]; }

// ==================== PRIVATE HELPERS ====================

// Game-themed cluster icon: colored dot with count number
export function _gameClusterIcon(cluster) {
  const count = cluster.getChildCount();
  let size, bg, border, shadow;
  if (count < 10) {
    size = 36;
    bg = "rgba(239,68,68,0.85)";
    border = "#fca5a5";
    shadow = "0 0 10px rgba(239,68,68,0.6)";
  } else if (count < 50) {
    size = 44;
    bg = "rgba(245,158,11,0.9)";
    border = "#fcd34d";
    shadow = "0 0 14px rgba(245,158,11,0.6)";
  } else {
    size = 52;
    bg = "rgba(168,85,247,0.9)";
    border = "#c4b5fd";
    shadow = "0 0 18px rgba(168,85,247,0.7)";
  }
  const fs = count >= 100 ? 11 : 13;
  return L.divIcon({
    html: `<div style="width:${size}px;height:${size}px;background:${bg};border:2px solid ${border};border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:bold;font-size:${fs}px;box-shadow:${shadow};text-shadow:0 1px 2px rgba(0,0,0,0.8);">${count}</div>`,
    className: "",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

// ==================== H3 MODULE LOADER ====================

/**
 * Dynamically load H3 spatial + procedural engine modules.
 * Shared by markers.js and territory.js.
 * Returns true if all modules are available, false otherwise (graceful degradation).
 */
export async function _loadH3Modules() {
  if (_h3Spatial && _proceduralEngine) return true;
  try {
    if (!_h3Spatial) _h3Spatial = await import("../core/h3-spatial.js");
    // Load the h3-js CDN library before anything tries to use H3 functions
    await _h3Spatial.ensureH3Loaded();
    if (!_proceduralEngine)
      _proceduralEngine = await import("../core/procedural-engine.js");
    if (!_h3Territory) _h3Territory = await import("../core/h3-territory.js");
    return true;
  } catch {
    // Modules not yet created — canvas layer will remain empty until they are
    return false;
  }
}

// ==================== MAP INITIALIZATION ====================
export async function initMap() {
  // Dynamic imports from sibling modules (avoids circular static dependencies)
  const { handleCanvasMonsterClick, loadProceduralMonsters,
          renderStaticMonsters } = await import('./monster-markers.js');
  const { updatePlayerPosition, initJoystick } = await import('./player-controls.js');
  const { updateFog } = await import('./fog.js');
  const { _throttledTerritoryUpdate, _updateTerritoryCanvas } = await import('./territory.js');
  const { renderPOIs } = await import('./poi-render.js');

  // Destroy previous map instance if it exists (prevents "already initialized" error)
  if (map) {
    map.remove();
    map = null;
  }

  map = L.map("map", {
    zoomControl: false,
    attributionControl: false,
    renderer: L.canvas(), // Optimize for 2600+ objects
  }).setView(
    [gameState.player.position.lat, gameState.player.position.lng],
    14,
  );

  // Satellite map
  L.tileLayer(
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    { maxZoom: 19, attribution: "Esri" },
  ).addTo(map);

  // Street labels
  L.tileLayer(
    "https://{s}.basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}{r}.png",
    { maxZoom: 19, opacity: 0.9, attribution: "CartoDB" },
  ).addTo(map);

  monsterCluster = L.markerClusterGroup({
    spiderfyOnMaxZoom: true,
    disableClusteringAtZoom: 16,
    maxClusterRadius: 300,
    chunkedLoading: true,
    chunkInterval: 50,
    chunkDelay: 20,
    animate: false,
    iconCreateFunction: _gameClusterIcon,
  });
  map.addLayer(monsterCluster);

  // Initialize Canvas monster layer (procedural engine — coexists with legacy MarkerCluster)
  canvasMonsterLayer = new CanvasEntityLayer({
    onClick: handleCanvasMonsterClick,
  });
  canvasMonsterLayer.addTo(map);

  // H3-based procedural loading on map move
  map.on("moveend", loadProceduralMonsters);

  poiCluster = L.markerClusterGroup({
    spiderfyOnMaxZoom: true,
    disableClusteringAtZoom: 16,
    maxClusterRadius: 300,
    chunkedLoading: true,
    chunkInterval: 50,
    chunkDelay: 20,
    animate: false,
    iconCreateFunction: _gameClusterIcon,
  });
  map.addLayer(poiCluster);

  citadelLayerGroup = L.layerGroup();
  map.addLayer(citadelLayerGroup);

  // Get userName from current auth user (more reliable than gameState after refresh)
  const { getCurrentUser } = await import("../firebase/firebase-service.js");
  const currentUser = getCurrentUser();
  const displayName =
    currentUser?.displayName ||
    gameState.player.userName ||
    gameState.player.name ||
    "Hero";

  const playerIcon = L.divIcon({
    html: `<div class="relative">
                <div class="player-marker">${gameState.player.avatar || "🧙"}</div>
                <div class="absolute -top-5 left-1/2 -translate-x-1/2 bg-black/60 text-yellow-300 text-[10px] px-2 py-0.5 rounded-full border border-yellow-500/50 whitespace-nowrap shadow-sm font-bold backdrop-blur-sm" style="z-index: 1000;">
                    ${displayName}
                </div>
               </div>`,
    className: "custom-player-icon",
    iconSize: [40, 40],
    iconAnchor: [20, 20],
  });
  playerMarker = L.marker(
    [gameState.player.position.lat, gameState.player.position.lng],
    { icon: playerIcon },
  ).addTo(map);

  // Player interaction radius
  playerRangeCircle = L.circle(
    [gameState.player.position.lat, gameState.player.position.lng],
    {
      radius: gameState.player.interactionRadius,
      className: "player-range",
      color: "#8b5cf6",
      weight: 3,
      fillOpacity: 0.05,
      dashArray: "10, 10",
    },
  ).addTo(map);

  map.on("click", (e) => {
    if (gameState.debug.enabled) {
      const targetLat = e.latlng.lat;
      const targetLng = e.latlng.lng;
      updatePlayerPosition(targetLat, targetLng);
    }
  });

  // Update fog on map movement
  map.on("move", updateFog);
  map.on("zoom", updateFog);
  map.on("zoomend", updateFog);

  initJoystick();

  // Load H3 library and initial procedural monsters
  _loadH3Modules().then((loaded) => {
    if (loaded) {
      loadProceduralMonsters();
      console.log("✅ H3 spatial engine initialized");
      _updateTerritoryCanvas();
    }
  });

  // Initialize Districts System
  import("./districts.js").then((module) => {
    module.initDistricts(map);
  });

  // ── Territory Canvas Layer ──────────────────────────────────
  try {
    territoryCanvasLayer = new TerritoryCanvasLayer({ fillOpacity: 0.15 });
    territoryCanvasLayer.addTo(map);
    console.log("🗺️ Territory canvas layer initialized");
  } catch (e) {
    console.warn("⚠️ Territory canvas layer failed to init:", e.message);
  }

  // ==================== OPTIMIZATION HANDLERS ====================
  // Prune distant objects and re-render nearby on move end (Memory Management)
  map.on("moveend", () => {
    const center = map.getCenter();
    pruneDistantObjects(center.lat, center.lng);

    // RE-RENDER to restore pruned markers that are now within range
    renderStaticMonsters(false);
    renderPOIs();

    // Update territory canvas (throttled to avoid expensive recomputes)
    _throttledTerritoryUpdate();
  });
}

// ==================== CITY & DISTRICTS ====================
export function getPlayerCity() {
  const pos = gameState.player.position;
  if (!pos) return null;

  let closestCity = null;
  let closestDist = Infinity;

  CITY_ANCHORS.forEach((city) => {
    const dist = getDistance(pos.lat, pos.lng, city.lat, city.lng);
    if (dist < closestDist) {
      closestDist = dist;
      closestCity = city;
    }
  });

  return closestCity;
}

export function updateDebugCoords() {
  if (!gameState.debug.enabled) return;
  const pos = gameState.player.position;
  const latEl = document.getElementById("debug-lat");
  const lngEl = document.getElementById("debug-lng");
  if (latEl) latEl.textContent = pos.lat.toFixed(6);
  if (lngEl) lngEl.textContent = pos.lng.toFixed(6);

  const city = getPlayerCity();
  const cityEl = document.getElementById("debug-city");
  if (cityEl) {
    cityEl.textContent = city ? city.name : "Wilderness";
  }
}

// ==================== DYNAMIC LOADING ====================

/**
 * Dynamic loading stub using the new Backend Optimization
 */
export async function setupDynamicLoading() {
  // Determine collections
  // const { fetchNearbyObjects } = await import('../firebase/firebase-service.js');
  // ... logic would go here
}

/**
 * Remove objects > 5km from player to free RAM
 */
export function pruneDistantObjects(lat, lng) {
  if (!monsterCluster) return;

  const MAX_DIST_KM = 5;
  let removedCount = 0;

  // Prune Monsters
  monsterCluster.eachLayer((layer) => {
    const mLat = layer.getLatLng().lat;
    const mLng = layer.getLatLng().lng;
    const dist = getDistance(lat, lng, mLat, mLng);

    if (dist > MAX_DIST_KM * 1000) {
      monsterCluster.removeLayer(layer);
      removedCount++;
      if (layer.options.id) _loadedObjectIds.delete(layer.options.id);
    }
  });

  // Prune POIs (Shops, Castles)
  if (poiCluster) {
    poiCluster.eachLayer((layer) => {
      const pLat = layer.getLatLng().lat;
      const pLng = layer.getLatLng().lng;
      const dist = getDistance(lat, lng, pLat, pLng);

      if (dist > MAX_DIST_KM * 1000) {
        poiCluster.removeLayer(layer);
        removedCount++;
      }
    });
  }

  if (removedCount > 0) {
    // console.log(`🧹 Garbage Collector: Removed ${removedCount} distant objects (>5km)`);
  }
}

// ==================== UTILITY FUNCTIONS ====================
export function getDistance(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δφ = ((lat2 - lat1) * Math.PI) / 180;
  const Δλ = ((lng2 - lng1) * Math.PI) / 180;

  const a =
    Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

// ==================== RTDB SYNC ====================

/**
 * Синхронізація позиції до RTDB з Leading + Trailing throttle.
 * Exported for markers.js (updatePlayerPosition).
 */
export function _syncPositionToRTDB(lat, lng) {
  const now = Date.now();

  // Завжди зберігаємо останню позицію в буфер
  _pendingSyncPosition = { lat, lng };

  // Leading edge: миттєва відправка, якщо throttle-вікно закрите
  if (now - lastSharedPosSync > POSITION_SYNC_THROTTLE) {
    _flushPositionSync();
  } else {
    // Trailing edge: запланувати відправку на кінець throttle-вікна
    if (!_trailingEdgeTimer) {
      const remaining = POSITION_SYNC_THROTTLE - (now - lastSharedPosSync);
      _trailingEdgeTimer = setTimeout(() => {
        _trailingEdgeTimer = null;
        if (_pendingSyncPosition) {
          _flushPositionSync();
        }
      }, remaining);
    }
  }
}

/**
 * Відправити позицію з буфера до RTDB (внутрішня функція)
 */
function _flushPositionSync() {
  if (!_pendingSyncPosition) return;
  const { lat, lng } = _pendingSyncPosition;
  _pendingSyncPosition = null;
  lastSharedPosSync = Date.now();

  import("../firebase/firebase-service.js").then(
    ({ updatePlayerLocationRTDB }) => {
      updatePlayerLocationRTDB(lat, lng);
    },
  );
}

// ==================== VISIBILITY MANAGEMENT ====================
export async function updateVisibility() {
  console.log("🔄 Updating visibility (5km boundary crossed)");
  const { fetchSpawnedObjectsOnce } =
    await import("../firebase/firebase-service.js");
  const objects = await fetchSpawnedObjectsOnce(true);

  const monsters = objects.filter((o) => o.type === "monster");
  setStaticMonsters(monsters);

  const { renderStaticMonsters } = await import("./markers.js");
  renderStaticMonsters(true);

  const { addExternalPOIs, renderPOIs } = await import("./poi-render.js");
  const pois = objects.filter(
    (o) => o.type === "shop" || o.type === "castle" || o.type === "vault",
  );
  addExternalPOIs(pois);
  if (typeof renderPOIs === "function") renderPOIs();
}

// ==================== PLAYER INTERACTION RADIUS ====================

/**
 * Update the player's interaction radius circle.
 * Called from gameState.js when Wisdom changes.
 */
window.updatePlayerInteractionRadius = function (newRadius) {
  if (playerRangeCircle) {
    playerRangeCircle.setRadius(newRadius);
    console.log(`⭕ Map Circle Updated: ${newRadius}m`);
  } else if (map && gameState.player.position) {
    // Create if missing
    playerRangeCircle = L.circle(
      [gameState.player.position.lat, gameState.player.position.lng],
      {
        radius: newRadius,
        className: "player-range",
        color: "#8b5cf6",
        fillColor: "#8b5cf6",
        fillOpacity: 0.1,
        weight: 3,
        dashArray: "10, 10",
      },
    ).addTo(map);
  }
};
