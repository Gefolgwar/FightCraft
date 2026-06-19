// map/ module barrel — public API re-exports

// Map initialization & core
export {
  initMap, getPlayerCity, updateDebugCoords,
  setupDynamicLoading, pruneDistantObjects, updateVisibility, getDistance,
  map, playerMarker, playerRangeCircle, monsterMarkers, monsterCluster,
  poiCluster, citadelLayerGroup, validTerritoryCells, otherPlayerMarkers,
  updatePlayerInteractionRadius,
} from './map-init.js';

// Player markers — creation, avatar, updates
export {
  getPlayerAvatar, createPlayerMarker, updateOtherPlayers,
  refreshAllPlayerMarkers, updatePlayerMarkerIcon,
} from './markers.js';

// Player controls — joystick, movement, character switching, arenas
export {
  initJoystick, updatePlayerPosition, centerOnPlayer,
  convertPlayerToOtherMarker, createPlayerMarkerAt, restorePlayerMarker,
  renderArena, removeArenaFromMap, isInsideArena, updateArenas,
  onPlayerAction,
} from './player-controls.js';

// Monster markers — H3 procedural + static rendering
export {
  handleCanvasMonsterClick, loadProceduralMonsters,
  renderStaticMonsters, markProceduralMonsterDefeated,
  setDefeatedMonsterIds, getLoadedH3Cells,
} from './monster-markers.js';

// Fog of war
export { calculateFogRadius, metersToPixels, updateFog } from './fog.js';

// Territory
export { initH3Territory, toggleTerritoryCanvas } from './territory.js';

// POI (re-exported from poi submodules)
export { checkAndFetchPOIs, addExternalPOIs, renderPOIs, showCastleDialog, showShopMenu } from './poi-render.js';
export { processIncome } from './poi-income.js';
