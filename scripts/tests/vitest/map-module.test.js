/**
 * Map Module — Decomposition Tests (Phase 7)
 *
 * Verifies that after splitting map.js into 4 files and poi.js into 2 files,
 * all public API symbols are re-exported correctly via map/index.js,
 * and pure computational functions produce correct results.
 *
 * Run: npx vitest run scripts/tests/vitest/map-module.test.js --config scripts/tests/vitest/vitest.config.js
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock Leaflet globally before any map module imports
vi.stubGlobal('L', {
  map: vi.fn(() => ({
    setView: vi.fn().mockReturnThis(),
    addLayer: vi.fn(),
    on: vi.fn(),
    remove: vi.fn(),
    getZoom: vi.fn(() => 14),
    getCenter: vi.fn(() => ({ lat: 52.484512, lng: 13.449876 })),
    latLngToContainerPoint: vi.fn(() => ({ x: 400, y: 300 })),
    hasLayer: vi.fn(() => false),
    removeLayer: vi.fn(),
  })),
  tileLayer: vi.fn(() => ({ addTo: vi.fn() })),
  marker: vi.fn(() => ({
    addTo: vi.fn().mockReturnThis(),
    setLatLng: vi.fn().mockReturnThis(),
    getLatLng: vi.fn(() => ({ lat: 52.484512, lng: 13.449876 })),
    setIcon: vi.fn(),
    bindTooltip: vi.fn().mockReturnThis(),
    on: vi.fn().mockReturnThis(),
    remove: vi.fn(),
    options: {},
  })),
  divIcon: vi.fn((opts) => opts),
  icon: vi.fn((opts) => opts),
  circle: vi.fn(() => ({
    addTo: vi.fn().mockReturnThis(),
    setLatLng: vi.fn(),
    setRadius: vi.fn(),
    remove: vi.fn(),
  })),
  layerGroup: vi.fn(() => ({
    addTo: vi.fn().mockReturnThis(),
    addLayer: vi.fn(),
    clearLayers: vi.fn(),
    eachLayer: vi.fn(),
  })),
  markerClusterGroup: vi.fn(() => ({
    addTo: vi.fn().mockReturnThis(),
    addLayer: vi.fn(),
    addLayers: vi.fn(),
    removeLayer: vi.fn(),
    clearLayers: vi.fn(),
    eachLayer: vi.fn(),
  })),
  canvas: vi.fn(() => ({})),
  latLngBounds: vi.fn(() => ({
    extend: vi.fn().mockReturnThis(),
    isValid: vi.fn(() => true),
  })),
});

// Mock CanvasEntityLayer and TerritoryCanvasLayer
vi.mock('@www/map/canvas-renderer.js', () => ({
  CanvasEntityLayer: vi.fn(() => ({
    addTo: vi.fn(),
    setEntities: vi.fn(),
    getEntityById: vi.fn(),
    _render: vi.fn(),
  })),
}));

vi.mock('@www/map/territory-canvas.js', () => ({
  TerritoryCanvasLayer: vi.fn(() => ({
    addTo: vi.fn(),
    setTerritories: vi.fn(),
    setVisible: vi.fn(),
    _visible: true,
  })),
}));

vi.mock('@www/map/territory-service.js', () => ({
  getGlobalOwner: vi.fn(),
  setCitadels: vi.fn(),
  getCitadels: vi.fn(() => []),
  computeAllTerritoryBoundaries: vi.fn(() => null),
}));

vi.mock('@www/core/discovery-service.js', () => ({
  checkDiscovery: vi.fn(async () => []),
  getDiscoveredCastles: vi.fn(() => []),
}));

vi.mock('@www/core/h3-territory.js', () => ({
  citadelColor: vi.fn(() => '#ff0000'),
}));

// Mock POI submodules (tested separately; avoid loading their full dependency tree)
vi.mock('@www/map/poi-render.js', () => ({
  checkAndFetchPOIs: vi.fn(),
  addExternalPOIs: vi.fn(),
  renderPOIs: vi.fn(),
  showCastleDialog: vi.fn(),
  showShopMenu: vi.fn(),
}));

vi.mock('@www/map/poi-income.js', () => ({
  processIncome: vi.fn(),
}));

// Unmock map modules so we can test real implementations
vi.unmock('@www/map/map.js');
vi.unmock('@www/map/map-init.js');
vi.unmock('@www/map/markers.js');
vi.unmock('@www/map/fog.js');
vi.unmock('@www/map/territory.js');
vi.unmock('@www/map/index.js');

// ═══════════════════════════════════════════════════════════════
//  1. map/index.js — Barrel Export Verification
// ═══════════════════════════════════════════════════════════════
describe('map/index.js barrel exports', () => {
  it('should export all map-init symbols', async () => {
    const mapModule = await import('@www/map/index.js');

    // Core map init
    expect(mapModule.initMap).toBeDefined();
    expect(typeof mapModule.initMap).toBe('function');
    expect(mapModule.initJoystick).toBeDefined();
    expect(mapModule.getPlayerCity).toBeDefined();
    expect(mapModule.updateDebugCoords).toBeDefined();
    expect(mapModule.setupDynamicLoading).toBeDefined();
    expect(mapModule.pruneDistantObjects).toBeDefined();
    expect(mapModule.updateVisibility).toBeDefined();
    expect(mapModule.getDistance).toBeDefined();
  });

  it('should export all marker symbols', async () => {
    const mapModule = await import('@www/map/index.js');

    expect(mapModule.createPlayerMarker).toBeDefined();
    expect(mapModule.updateOtherPlayers).toBeDefined();
    expect(mapModule.refreshAllPlayerMarkers).toBeDefined();
    expect(mapModule.updatePlayerMarkerIcon).toBeDefined();
    expect(mapModule.updatePlayerPosition).toBeDefined();
    expect(mapModule.getPlayerAvatar).toBeDefined();
    expect(mapModule.centerOnPlayer).toBeDefined();

    // Character switching
    expect(mapModule.convertPlayerToOtherMarker).toBeDefined();
    expect(mapModule.createPlayerMarkerAt).toBeDefined();
    expect(mapModule.restorePlayerMarker).toBeDefined();

    // Arenas
    expect(mapModule.renderArena).toBeDefined();
    expect(mapModule.removeArenaFromMap).toBeDefined();
    expect(mapModule.isInsideArena).toBeDefined();
    expect(mapModule.updateArenas).toBeDefined();

    // Monster rendering
    expect(mapModule.renderStaticMonsters).toBeDefined();
    expect(mapModule.markProceduralMonsterDefeated).toBeDefined();
    expect(mapModule.setDefeatedMonsterIds).toBeDefined();
    expect(mapModule.getLoadedH3Cells).toBeDefined();
    expect(mapModule.loadProceduralMonsters).toBeDefined();
  });

  it('should export all fog symbols', async () => {
    const mapModule = await import('@www/map/index.js');

    expect(mapModule.calculateFogRadius).toBeDefined();
    expect(mapModule.metersToPixels).toBeDefined();
    expect(mapModule.updateFog).toBeDefined();
  });

  it('should export all territory symbols', async () => {
    const mapModule = await import('@www/map/index.js');

    expect(mapModule.initH3Territory).toBeDefined();
    expect(mapModule.toggleTerritoryCanvas).toBeDefined();
  });

  it('should export shared state variables', async () => {
    const mapModule = await import('@www/map/index.js');

    // These are exported as let/const bindings
    expect('map' in mapModule).toBe(true);
    expect('playerMarker' in mapModule).toBe(true);
    expect('monsterMarkers' in mapModule).toBe(true);
    expect('monsterCluster' in mapModule).toBe(true);
    expect('poiCluster' in mapModule).toBe(true);
    expect('citadelLayerGroup' in mapModule).toBe(true);
    expect('validTerritoryCells' in mapModule).toBe(true);
    expect('otherPlayerMarkers' in mapModule).toBe(true);
    expect('playerRangeCircle' in mapModule).toBe(true);
  });

  it('should export POI symbols', async () => {
    const mapModule = await import('@www/map/index.js');

    expect(mapModule.checkAndFetchPOIs).toBeDefined();
    expect(mapModule.addExternalPOIs).toBeDefined();
    expect(mapModule.renderPOIs).toBeDefined();
    expect(mapModule.showCastleDialog).toBeDefined();
    expect(mapModule.showShopMenu).toBeDefined();
    expect(mapModule.processIncome).toBeDefined();
  });
});

// ═══════════════════════════════════════════════════════════════
//  2. getDistance() — Haversine formula
// ═══════════════════════════════════════════════════════════════
describe('getDistance()', () => {
  let getDistance;

  beforeEach(async () => {
    const mod = await import('@www/map/index.js');
    getDistance = mod.getDistance;
  });

  it('should return 0 for identical coordinates', () => {
    expect(getDistance(52.5, 13.4, 52.5, 13.4)).toBe(0);
  });

  it('should calculate Berlin to Kyiv ~1200km', () => {
    const dist = getDistance(52.52, 13.405, 50.45, 30.523);
    expect(dist).toBeGreaterThan(1_200_000);
    expect(dist).toBeLessThan(1_350_000);
  });

  it('should be symmetric', () => {
    const d1 = getDistance(52.52, 13.405, 50.45, 30.523);
    const d2 = getDistance(50.45, 30.523, 52.52, 13.405);
    expect(Math.abs(d1 - d2)).toBeLessThan(1);
  });

  it('should return meters (short distance ~111m for 0.001 degrees lat)', () => {
    const dist = getDistance(52.5, 13.4, 52.501, 13.4);
    expect(dist).toBeGreaterThan(100);
    expect(dist).toBeLessThan(120);
  });
});

// ═══════════════════════════════════════════════════════════════
//  3. isInsideArena()
// ═══════════════════════════════════════════════════════════════
describe('isInsideArena()', () => {
  let isInsideArena;

  beforeEach(async () => {
    const mod = await import('@www/map/index.js');
    isInsideArena = mod.isInsideArena;
  });

  it('should return true when player is at arena center', () => {
    expect(isInsideArena(52.5, 13.4, { lat: 52.5, lng: 13.4 }, 50)).toBe(true);
  });

  it('should return false when player is far from arena', () => {
    expect(isInsideArena(53.0, 14.0, { lat: 52.5, lng: 13.4 }, 50)).toBe(false);
  });
});

// ═══════════════════════════════════════════════════════════════
//  4. calculateFogRadius() — depends on gameState
// ═══════════════════════════════════════════════════════════════
describe('calculateFogRadius()', () => {
  let calculateFogRadius, gameState;

  beforeEach(async () => {
    const mapMod = await import('@www/map/index.js');
    calculateFogRadius = mapMod.calculateFogRadius;

    const gsMod = await import('@www/core/gameState.js');
    gameState = gsMod.gameState;

    // Set known stats
    gameState.player.intuition = 10;
    gameState.player.wisdom = 10;
  });

  it('should compute radius from base + intuition + wisdom', () => {
    // 100 + 10*5 + 10*3 = 100 + 50 + 30 = 180
    expect(calculateFogRadius()).toBe(180);
  });

  it('should increase with higher stats', () => {
    gameState.player.intuition = 20;
    gameState.player.wisdom = 20;
    // 100 + 20*5 + 20*3 = 100 + 100 + 60 = 260
    expect(calculateFogRadius()).toBe(260);
  });
});

// ═══════════════════════════════════════════════════════════════
//  5. File size constraints (acceptance criteria)
// ═══════════════════════════════════════════════════════════════
describe('File size constraints', () => {
  it('all new files should be under 500 lines', async () => {
    const fs = await import('fs');
    const path = await import('path');

    const mapDir = path.resolve(import.meta.dirname, '../../../www/map');
    const newFiles = [
      'map-init.js',
      'markers.js',
      'fog.js',
      'territory.js',
      'poi-render.js',
      'poi-income.js',
      'index.js',
    ];

    for (const file of newFiles) {
      const filePath = path.join(mapDir, file);
      if (fs.existsSync(filePath)) {
        const content = fs.readFileSync(filePath, 'utf-8');
        const lineCount = content.split('\n').length;
        expect(lineCount, `${file} has ${lineCount} lines (max 500)`).toBeLessThanOrEqual(500);
      }
    }
  });
});
