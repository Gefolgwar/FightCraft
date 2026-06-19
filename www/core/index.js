export { logout, startGameWithCharacter, updateQuestProgress } from './app.js';

export { initLogger, toggleDebugConsole, clearDebugConsole } from './logger.js';

export {
  initializeDebugMode,
  toggleDebugMode,
  teleportToCoords,
  resetGame,
  spawnTestMonsters,
  healPlayer,
  giveTestItems,
  addTestXP,
  addTestGold,
  setMoveSpeed,
} from './debug.js';

export { runStartupDiagnostics } from './diagnostics.js';
export { bus } from './event-bus.js';
export { session } from './session.js';

export {
  initDiscoveryService,
  loadDiscoveryState,
  checkDiscovery,
  getDiscoveredCastles,
  getDiscoveredCells,
  addCastle,
  setCastles,
} from './discovery-service.js';

export {
  updateRegeneration,
  setupWorldSync,
  startGameLoops,
  stopGameLoops,
} from './game-loops.js';

export {
  restorePlayerDefaults,
  loadAndRenderWorld,
  initSubscriptionsAndSubsystems,
  syncSettingsUI,
  finalizeStartup,
  createProgressUpdater,
} from './init-helpers.js';
