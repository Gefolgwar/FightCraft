/**
 * Vitest Global Setup
 * 
 * Bootstraps minimal browser globals so that www/ ESM modules
 * can be imported in Node without crashing on missing APIs.
 * 
 * IMPORTANT: This file runs BEFORE every test file.
 */
import { vi } from 'vitest';
import { mockBrowserGlobals, mockFirebaseService } from './mocks.js';

// Install browser-like globals (window, document, localStorage, etc.)
mockBrowserGlobals();

// Pre-mock Firebase so any transitive import of firebase-service.js is safe
vi.mock('@www/firebase/firebase-service.js', () => mockFirebaseService());
vi.mock('../../../www/firebase/firebase-service.js', () => mockFirebaseService());

// Pre-mock DOM-dependent modules that are transitively imported
vi.mock('@www/auth-ui/ui-controller.js', () => ({
  showNotification: vi.fn(),
  addEventLog: vi.fn(),
  updateHUD: vi.fn(),
  updateEventLogDisplay: vi.fn(),
  renderInventory: vi.fn(),
  updateAdminPlayersList: vi.fn(),
  renderOnlinePlayersList: vi.fn(),
  refreshPlayersList: vi.fn(),
  updateMultiplayerDebugUI: vi.fn(),
  refreshSettingsVisibility: vi.fn(),
}));

vi.mock('@www/map/map.js', () => ({
  getDistance: vi.fn(() => 0),
  renderStaticMonsters: vi.fn(),
  isInsideArena: vi.fn(() => true),
  initMap: vi.fn(),
  updatePlayerPosition: vi.fn(),
  updateOtherPlayers: vi.fn(),
  updateDebugCoords: vi.fn(),
  centerOnPlayer: vi.fn(),
  updateArenas: vi.fn(),
  renderArena: vi.fn(),
}));

// Pre-mock the new map sub-modules so transitive imports in other tests are safe
vi.mock('@www/map/index.js', () => ({
  getDistance: vi.fn(() => 0),
  renderStaticMonsters: vi.fn(),
  isInsideArena: vi.fn(() => true),
  initMap: vi.fn(),
  updatePlayerPosition: vi.fn(),
  updateOtherPlayers: vi.fn(),
  updateDebugCoords: vi.fn(),
  centerOnPlayer: vi.fn(),
  updateArenas: vi.fn(),
  renderArena: vi.fn(),
  map: null,
  playerMarker: null,
  playerRangeCircle: null,
  monsterMarkers: [],
  monsterCluster: null,
  poiCluster: null,
  citadelLayerGroup: null,
  validTerritoryCells: new Set(),
  otherPlayerMarkers: {},
  checkAndFetchPOIs: vi.fn(),
  addExternalPOIs: vi.fn(),
  renderPOIs: vi.fn(),
  showCastleDialog: vi.fn(),
  showShopMenu: vi.fn(),
  processIncome: vi.fn(),
  initH3Territory: vi.fn(),
  toggleTerritoryCanvas: vi.fn(),
  calculateFogRadius: vi.fn(() => 180),
  metersToPixels: vi.fn(() => 100),
  updateFog: vi.fn(),
}));

vi.mock('@www/core/app.js', () => ({
  saveGame: vi.fn(),
}));

const mockH3Spatial = {
  H3_RES_CITADEL: 4,
  H3_RES_ENTITY: 8,
  H3_RES_CLUSTER: 6,
  H3_RES_DISCOVERY: 6,
  h3ToLatLng: vi.fn((h3Index) => {
    let hash = 0;
    for (let i = 0; i < h3Index.length; i++) {
      hash = (hash * 31 + h3Index.charCodeAt(i)) & 0xffffffff;
    }
    return {
      lat: 52.5 + (hash % 100) / 10000,
      lng: 13.4 + (hash % 200) / 10000,
    };
  }),
  latLngToH3: vi.fn((lat, lng, res) => {
    return `${res || 8}${Math.floor(lat * 100)}${Math.floor(lng * 100)}`;
  }),
  getCellsInRadius: vi.fn((lat, lng, radiusKm, res) => {
    const cells = [];
    const base = `${res || 4}${Math.floor(lat * 10)}${Math.floor(lng * 10)}`;
    for (let i = 0; i < 30; i++) cells.push(`${base}_${i}`);
    return cells;
  }),
  getViewportCells: vi.fn(() => ["cell1", "cell2"]),
  ensureH3Loaded: vi.fn(async () => ({})),
};

vi.mock('@www/core/h3-spatial.js', () => mockH3Spatial);
vi.mock('@www/procedural/h3-spatial.js', () => mockH3Spatial);

// Globally mock firebase-init.js to prevent Node from evaluating external HTTPS imports
const mockFirebaseInit = {
  initializeApp: vi.fn(),
  initializeFirestore: vi.fn(),
  doc: vi.fn(),
  setDoc: vi.fn(async () => {}),
  getDoc: vi.fn(async () => ({ exists: () => false, data: () => null })),
  getDocs: vi.fn(async () => ({ forEach: () => {} })),
  deleteDoc: vi.fn(async () => {}),
  updateDoc: vi.fn(async () => {}),
  onSnapshot: vi.fn(() => () => {}),
  serverTimestamp: vi.fn(() => new Date()),
  collection: vi.fn(),
  collectionGroup: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
  writeBatch: vi.fn(() => ({ set: vi.fn(), commit: vi.fn() })),
  getDatabase: vi.fn(),
  ref: vi.fn(),
  set: vi.fn(async () => {}),
  push: vi.fn(() => ({ key: 'mock-key', set: vi.fn() })),
  update: vi.fn(async () => {}),
  remove: vi.fn(async () => {}),
  onChildAdded: vi.fn(() => () => {}),
  onChildChanged: vi.fn(() => () => {}),
  runTransaction: vi.fn(async (db, fn) => fn({ get: async () => ({}), set: () => {}, update: () => {}, delete: () => {} })),
  onValue: vi.fn(() => () => {}),
  off: vi.fn(),
  onDisconnect: vi.fn(() => ({ set: vi.fn(), remove: vi.fn() })),
  rtdbQuery: vi.fn(),
  orderByChild: vi.fn(),
  equalTo: vi.fn(),
  rtdbTimestamp: vi.fn(() => Date.now()),
  getAuth: vi.fn(() => ({})),
  signOut: vi.fn(async () => {}),
  onAuthStateChanged: vi.fn(() => () => {}),
  updateProfile: vi.fn(async () => {}),
  getStorage: vi.fn(),
  monitoredGetDoc: vi.fn(async () => ({ exists: () => false, data: () => null })),
  monitoredGetDocs: vi.fn(async () => ({ forEach: () => {} })),
  monitoredOnSnapshot: vi.fn(() => () => {}),
  gameState: {},
  recalculateStats: vi.fn(),
  fastHash: vi.fn((s) => s),
  firebaseConfig: {},
  app: {},
  db: {},
  auth: {},
  rtdb: {},
  storage: {},
  currentUser: { uid: 'test-user-001' },
  userRole: 'player',
  initFirebase: vi.fn(async () => true),
  getCurrentUser: vi.fn(() => ({ uid: 'test-user-001' })),
  getDb: vi.fn(),
  getAuthObj: vi.fn(),
  setCurrentUser: vi.fn(),
  setUserRole: vi.fn(),
};

vi.mock('@www/firebase/firebase-init.js', () => mockFirebaseInit);
vi.mock('../../../www/firebase/firebase-init.js', () => mockFirebaseInit);

// Global mocks for snapshot-service.js
const mockSnapshotService = {
  CHUNK_SIZE_LIMIT: 800000,
  DOCUMENT_OVERHEAD: 500,
  BATCH_OP_LIMIT: 450,
  ACTIVATION_CONCURRENCY: 4,
  SNAPSHOT_VERSION: 3,
  PACKING_PRIORITY: ["zones", "citadels", "shops", "vaults", "castles", "monsters"],
  SKELETON_TYPES: ["zones", "citadels", "shops", "vaults"],
  OVERFLOW_TYPES: ["castles", "monsters"],
  GENERATION_RATIOS: { monsters: 4000, castles: 5000, shops: 16000, vaults: 34783, citadels: 190476 },
  calculateCityCounts: vi.fn(() => ({})),
  splitCityIntoChunks: vi.fn(() => ({ parts: [], partMap: {}, counts: {} })),
  saveChunkedSnapshot: vi.fn(async () => 'mock-snapshot-id'),
  loadChunkedSnapshot: vi.fn(async () => ({ metadata: {}, objectsByCity: {} })),
  loadCityChunks: vi.fn(async () => ({})),
  saveZoneChunks: vi.fn(async () => true),
  loadZoneChunks: vi.fn(async () => ({ type: 'FeatureCollection', features: [] })),
  commitBatchesWithLimit: vi.fn(async () => {}),
};
vi.mock('@www/world/snapshot-service.js', () => mockSnapshotService);
vi.mock('../../../www/world/snapshot-service.js', () => mockSnapshotService);

// Global mocks for snapshot-activation.js
const mockSnapshotActivation = {
  activateSnapshot: vi.fn(async () => true),
  cleanupOldSnapshotObjects: vi.fn(async () => {}),
};
vi.mock('@www/world/snapshot-activation.js', () => mockSnapshotActivation);
vi.mock('../../../www/world/snapshot-activation.js', () => mockSnapshotActivation);

// Global mocks for firebase-monitor.js
const mockFirebaseMonitor = {
  monitoredGetDoc: vi.fn(async () => ({ exists: () => false, data: () => null })),
  monitoredGetDocs: vi.fn(async () => ({ empty: true, size: 0, docs: [] })),
  monitoredOnSnapshot: vi.fn(() => () => {}),
};
vi.mock('@www/firebase/firebase-monitor.js', () => mockFirebaseMonitor);
vi.mock('../../../www/firebase/firebase-monitor.js', () => mockFirebaseMonitor);



