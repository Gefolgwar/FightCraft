// map.js — Backward compatibility barrel (deprecated)
// Consumers should import from './index.js' instead.
// This file exists so that ./poi.js (not yet refactored) continues to work.
// Remove this file after poi.js is updated to import from ./map-init.js or ./index.js.
export * from './map-init.js';
export * from './markers.js';
export * from './fog.js';
export * from './territory.js';
