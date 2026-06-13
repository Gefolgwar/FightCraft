// territory.js — H3 territory system: citadel markers, zone rendering, Voronoi computation
import { gameState } from "../core/gameState.js";
import { showNotification } from "../auth-ui/ui-controller.js";
import { checkDiscovery } from "../core/discovery-service.js";
import { citadelColor } from "../core/h3-territory.js";
import {
  setCitadels,
  getCitadels,
  computeAllTerritoryBoundaries,
} from "./territory-service.js";
import {
  map, citadelLayerGroup, territoryCanvasLayer, validTerritoryCells,
  _h3Territory, _cityBoundaries, _zoneCache,
  TERRITORY_UPDATE_THROTTLE,
  getDistance, _loadH3Modules,
  setCityBoundaries, setLastTerritoryUpdate, getLastTerritoryUpdate,
} from "./map-init.js";

// ==================== TERRITORY CANVAS RENDERING ====================

/**
 * Recompute territory boundaries from the citadel cache and update the canvas layer.
 * Called when citadels change (discovery, capture, power change).
 */
export function _throttledTerritoryUpdate() {
  const now = Date.now();
  if (now - getLastTerritoryUpdate() < TERRITORY_UPDATE_THROTTLE) return;
  setLastTerritoryUpdate(now);
  _updateTerritoryCanvas();
}

/**
 * Initialize H3 territory system: load citadels from Firestore, compute boundaries.
 * Called from app.js after Firebase is ready.
 */
export async function initH3Territory() {
  try {
    const loaded = await _loadH3Modules();
    if (!loaded) {
      console.warn("⚠️ H3 modules not available for territory init");
      return;
    }

    // Load city boundaries for Voronoi zone generation
    if (!_cityBoundaries) {
      try {
        const bResp = await fetch("../gameplay/world_cities_boundaries.json");
        if (bResp.ok) {
          const data = await bResp.json();
          setCityBoundaries(data);
          const count = Object.keys(data).filter(
            (k) => data[k].boundary,
          ).length;
          console.log(`🗺️ Loaded city boundaries for ${count} cities`);
        }
      } catch (e) {
        console.warn("⚠️ City boundaries not available:", e.message);
      }
    }

    // Load citadels from Firestore castles collection
    const { subscribeToCastles } =
      await import("../firebase/firebase-service.js");
    subscribeToCastles((castlesMap) => {
      const citadels = Object.entries(castlesMap)
        .map(([id, data]) => ({
          id,
          lat: data.lat ?? data.position?.lat,
          lng: data.lng ?? data.position?.lng,
          name: data.name || `Citadel ${id.substring(0, 6)}`,
          powerMultiplier: data.powerMultiplier || 1,
          ownerId: data.ownerId || null,
          ownerName: data.ownerName || null,
          cityId: data.cityId || null,
        }))
        .filter(
          (c) =>
            c.lat != null && c.lng != null && !isNaN(c.lat) && !isNaN(c.lng),
        );

      setCitadels(citadels);
      _updateTerritoryCanvas();
      console.log(
        `🏰 Loaded ${citadels.length} citadels from Firestore → H3 territory updated`,
      );
    });

    // Trigger initial H3 discovery on load
    if (gameState && gameState.player && gameState.player.position) {
      const { lat, lng } = gameState.player.position;
      checkDiscovery(lat, lng)
        .then((newCastles) => {
          if (newCastles && newCastles.length > 0) {
            console.log(
              `🏰 Initial discovery: ${newCastles.length} new castle(s)!`,
            );
            showNotification(
              `🏰 Discovered ${newCastles.length} new landmark(s)!`,
              "success",
            );
          }
        })
        .catch(() => {});
    }
  } catch (e) {
    console.warn("⚠️ H3 territory init failed:", e.message);
  }
}

function _updateCitadelMarkers() {
  if (!citadelLayerGroup) return;
  citadelLayerGroup.clearLayers();

  const citadels = getCitadels();
  if (citadels.length === 0) return;

  citadels.forEach((citadel) => {
    if (
      citadel.lat == null ||
      citadel.lng == null ||
      isNaN(citadel.lat) ||
      isNaN(citadel.lng)
    ) {
      console.warn(
        `⚠️ Skipping citadel "${citadel.name || citadel.id}" — invalid coords:`,
        citadel.lat,
        citadel.lng,
      );
      return;
    }

    const iconHtml = `
      <div class="w-12 h-12 flex items-center justify-center relative bg-transparent">
          <div class="absolute inset-0 rounded-full blur-md opacity-40 bg-orange-500"></div>
          <div class="text-3xl filter drop-shadow-[0_2px_2px_rgba(0,0,0,0.5)] z-10 leading-none select-none">🏯</div>
      </div>
    `;

    const markerIcon = L.divIcon({
      html: iconHtml,
      className: "custom-tpl-icon",
      iconSize: [48, 48],
      iconAnchor: [24, 24],
    });

    const marker = L.marker([citadel.lat, citadel.lng], {
      icon: markerIcon,
      zIndexOffset: 3000,
    });

    const ownerText = citadel.ownerName
      ? `<div class="text-yellow-400 font-bold">👑 ${citadel.ownerName}</div>`
      : `<div class="text-gray-400 italic">Unclaimed</div>`;
    marker.bindTooltip(
      `
        <div class="text-center p-1">
            <div class="font-bold text-lg text-orange-300">${citadel.name || "Citadel"}</div>
            ${ownerText}
        </div>
    `,
      { direction: "top", permanent: false },
    );

    marker.on("click", () => {
      const dist = getDistance(
        gameState.player.position.lat,
        gameState.player.position.lng,
        citadel.lat,
        citadel.lng,
      );
      if (dist <= 50) {
        if (window.openCitadelMenu) window.openCitadelMenu();
      } else {
        showNotification(
          "❌ Get closer to interact with the Citadel!",
          "warning",
        );
      }
    });

    citadelLayerGroup.addLayer(marker);
  });
}

export function _updateTerritoryCanvas() {
  _updateCitadelMarkers();

  if (!territoryCanvasLayer) return;

  const citadels = getCitadels();

  // If H3 module is loaded and we have citadels, use H3 rendering
  if (_h3Territory && citadels.length > 0) {
    try {
      let h3Territories;

      // Try zone-engine for cities with boundaries (continuous Voronoi zones)
      if (_cityBoundaries && window.h3) {
        h3Territories = _computeZoneEngineTerritories(citadels);
      }

      // Fallback to legacy H3 territory (no boundaries)
      if (!h3Territories || h3Territories.length === 0) {
        h3Territories = _h3Territory.computeH3Boundaries(citadels, 7, 5);
      }

      territoryCanvasLayer.setH3Territories(h3Territories);

      // Save strictly visible cells so monsters only spawn inside them
      validTerritoryCells.clear();
      for (const t of h3Territories) {
        if (t.cells) {
          for (const cell of t.cells) {
            validTerritoryCells.add(cell);
          }
        }
      }

      // Re-evaluate monsters now that the zones have updated
      setTimeout(async () => {
        const { loadProceduralMonsters, renderStaticMonsters } = await import('./markers.js');
        loadProceduralMonsters();
        renderStaticMonsters();
      }, 50);

      const visibleCitadels = citadels.length;
      const visibleZones = h3Territories.length;
      const totalCells = h3Territories.reduce(
        (sum, t) => sum + (t.cells?.length || 0),
        0,
      );
      console.log(
        `🏰 Territory Update: ${visibleCitadels} citadels, ${visibleZones} zones, ${totalCells} hex cells`,
      );
      return;
    } catch (e) {
      console.warn(
        "⚠️ H3 territory rendering failed, falling back to polygon:",
        e.message,
      );
    }
  }

  // Fallback: legacy raycast polygon rendering
  try {
    const territories = computeAllTerritoryBoundaries(24, 30);
    territoryCanvasLayer.setTerritories(territories);
    if (citadels.length > 0) {
      console.log(
        `🏰 Legacy Territory Update: ${citadels.length} citadels (polygon mode)`,
      );
    }
  } catch (e) {
    console.warn("⚠️ Territory canvas update failed:", e.message);
  }
}

/**
 * Compute H3 territories using zone-engine for cities with OSM boundaries.
 * Falls back to legacy h3-territory for citadels without boundaries.
 * Returns h3Territories array compatible with TerritoryCanvasLayer.
 */
function _computeZoneEngineTerritories(citadels) {
  const h3 = window.h3;
  if (!h3 || !_cityBoundaries) return null;

  // Group citadels by cityId
  const cityGroups = new Map();
  const noCityCitadels = [];

  for (const c of citadels) {
    if (c.cityId && _cityBoundaries[c.cityId]?.boundary) {
      if (!cityGroups.has(c.cityId)) {
        cityGroups.set(c.cityId, []);
      }
      cityGroups.get(c.cityId).push(c);
    } else {
      noCityCitadels.push(c);
    }
  }

  if (cityGroups.size === 0) return null;

  const allTerritories = [];

  for (const [cityId, cityCitadels] of cityGroups) {
    const entry = _cityBoundaries[cityId];
    const coords = entry.boundary;

    let outerRing = null;
    if (
      Array.isArray(coords[0]) &&
      Array.isArray(coords[0][0]) &&
      typeof coords[0][0][0] === "number"
    ) {
      outerRing = coords[0];
    } else if (Array.isArray(coords[0]) && typeof coords[0][0] === "number") {
      outerRing = coords;
    }
    if (!outerRing || outerRing.length < 3) continue;

    const cacheKey = cityId + "_" + cityCitadels.length;
    if (!_zoneCache.has(cacheKey)) {
      const h3Ring = outerRing.map(([lng, lat]) => [lat, lng]);
      let cells;
      try {
        cells = h3.polygonToCells(h3Ring, 7);
      } catch (e) {
        continue;
      }
      if (cells.length === 0) continue;

      const zones = new Map();
      for (const c of cityCitadels) {
        zones.set(c.id, { citadel: c, cells: [] });
      }
      for (const cell of cells) {
        const [clat, clng] = h3.cellToLatLng(cell);
        let nearest = null;
        let minDist = Infinity;
        for (const c of cityCitadels) {
          const dlat = clat - c.lat;
          const dlng = clng - c.lng;
          const d = dlat * dlat + dlng * dlng;
          if (d < minDist) {
            minDist = d;
            nearest = c;
          }
        }
        if (nearest) zones.get(nearest.id).cells.push(cell);
      }

      _zoneCache.set(cacheKey, zones);
    }

    const zones = _zoneCache.get(cacheKey);

    for (const [citadelId, zone] of zones) {
      if (zone.cells.length === 0) continue;
      allTerritories.push({
        citadelId,
        citadel: zone.citadel,
        cells: zone.cells,
        hexBoundaries: zone.cells.map((cell) => {
          const verts = h3.cellToBoundary(cell);
          return verts.map(([lat, lng]) => ({ lat, lng }));
        }),
        ownerId: zone.citadel.ownerId,
        ownerName: zone.citadel.ownerName,
        color: citadelColor(zone.citadel.id || citadelId),
      });
    }
  }

  // For citadels without boundaries, use legacy h3-territory
  if (noCityCitadels.length > 0 && _h3Territory) {
    try {
      const legacyTerritories = _h3Territory.computeH3Boundaries(
        noCityCitadels,
        7,
        5,
      );
      allTerritories.push(...legacyTerritories);
    } catch (e) {
      console.warn("⚠️ Legacy territory fallback failed:", e.message);
    }
  }

  return allTerritories.length > 0 ? allTerritories : null;
}

/**
 * Toggle the territory canvas layer visibility.
 */
export function toggleTerritoryCanvas() {
  if (!territoryCanvasLayer) return;
  const isVisible = territoryCanvasLayer._visible;
  territoryCanvasLayer.setVisible(!isVisible);
}

window.toggleTerritoryCanvas = toggleTerritoryCanvas;
