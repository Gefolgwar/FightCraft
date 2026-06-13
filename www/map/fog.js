// fog.js — Fog of war rendering
import { gameState } from "../core/gameState.js";
import { map } from "./map-init.js";

// ==================== FOG OF WAR ====================

export function calculateFogRadius() {
  const baseRadiusMeters =
    100 + gameState.player.intuition * 5 + gameState.player.wisdom * 3;
  return baseRadiusMeters;
}

export function metersToPixels(meters) {
  if (!map) return 100;
  const zoom = map.getZoom();
  const lat = gameState.player.position.lat;
  const metersPerPixel =
    (156543.03392 * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, zoom);
  return meters / metersPerPixel;
}

export function updateFog() {
  if (!gameState.settings.fog) return;
  if (!map) return;

  try {
    const point = map.latLngToContainerPoint([
      gameState.player.position.lat,
      gameState.player.position.lng,
    ]);
    const fog = document.getElementById("fog");
    if (!fog) return;

    fog.style.setProperty("--player-x", point.x + "px");
    fog.style.setProperty("--player-y", point.y + "px");

    const radius = calculateFogRadius();
    const pixels = metersToPixels(radius);

    fog.style.setProperty("--fog-radius-inner", pixels + "px");
    fog.style.setProperty("--fog-radius-mid", pixels * 1.5 + "px");
    fog.style.setProperty("--fog-radius-outer", pixels * 2.25 + "px");
    fog.style.setProperty("--fog-radius-max", pixels * 3.125 + "px");
  } catch (e) {
    console.warn("Fog update error:", e);
  }
}
