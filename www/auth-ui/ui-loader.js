// Shim — ui-loader.js moved to core/ui-loader.js
// This file exists for backward compatibility only.
// Load the real ui-loader from its new location.
const script = document.createElement('script');
script.src = '../core/ui-loader.js';
document.head.appendChild(script);
