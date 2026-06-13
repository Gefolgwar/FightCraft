/**
 * Admin Recipe UI Component
 *
 * Handles UI-specific operations for recipe-based procedural generation,
 * including rendering the recipe selector dropdown and wiring up event handlers
 * on the admin dashboards.
 *
 * Delegates data operations to `./admin-recipe-adapter.js`.
 */

import {
  getCurrentRecipe,
  saveLayerTemplates,
  activateCurrentRecipe,
  deactivateCurrentRecipe,
  createNewRecipe,
  loadRecipeForEditing,
  getRecipeList,
  generatePreview,
  getPreviewObjects,
} from './admin-recipe-adapter.js';

const LOG_PREFIX = '🔧 [RecipeUI]';
const VALID_LAYERS = ['monsters', 'shops', 'vaults', 'castles'];

/**
 * Validate a layer name.
 * @param {string} layerName
 * @returns {boolean}
 */
function isValidLayer(layerName) {
  return VALID_LAYERS.includes(layerName);
}

/**
 * Render recipe selector dropdown HTML.
 * Called by admin pages to populate their snapshot/recipe selector.
 * @param {string} containerId - DOM element ID to render into
 * @param {Function} onSelect - Callback when a recipe is selected: (recipeId: string) => void
 */
export async function renderRecipeSelector(containerId, onSelect) {
  const container = document.getElementById(containerId);
  if (!container) {
    console.error(LOG_PREFIX + ' Container not found: #' + containerId);
    return;
  }

  console.log(LOG_PREFIX + ' Rendering recipe selector into #' + containerId);

  try {
    const recipes = await getRecipeList();
    const currentRecipe = getCurrentRecipe();

    // Build the select element
    const select = document.createElement('select');
    select.id = containerId + '-select';
    select.className = 'w-full p-2 rounded bg-gray-800 text-white border border-gray-600 text-sm';

    // "Create New" option
    const newOpt = document.createElement('option');
    newOpt.value = 'new';
    newOpt.textContent = '+ Create New Recipe';
    select.appendChild(newOpt);

    // Existing recipes
    for (const recipe of recipes) {
      const opt = document.createElement('option');
      opt.value = recipe.id;

      var statusIcon = '\u26AA'; // default: white circle
      if (recipe.status === 'active') statusIcon = '\uD83D\uDFE2'; // green circle
      else if (recipe.status === 'preview') statusIcon = '\uD83D\uDFE1'; // yellow circle

      var layerCount = 0;
      if (recipe.layers) {
        var layerKeys = Object.keys(recipe.layers);
        for (var k = 0; k < layerKeys.length; k++) {
          var layer = recipe.layers[layerKeys[k]];
          layerCount += (layer.templates ? layer.templates.length : 0);
        }
      }

      opt.textContent = statusIcon + ' ' + recipe.id.replace('recipe_', 'R') + ' (v' + recipe.version + ', ' + layerCount + ' templates)';

      // Pre-select the current recipe
      if (currentRecipe && recipe.id === currentRecipe.id) {
        opt.selected = true;
      }

      select.appendChild(opt);
    }

    // Wire up change handler
    select.addEventListener('change', async function () {
      const val = select.value;

      if (val === 'new') {
        const newRecipe = await createNewRecipe();
        if (onSelect) onSelect(newRecipe.id);
        // Re-render to include the new recipe in the list
        await renderRecipeSelector(containerId, onSelect);
      } else {
        await loadRecipeForEditing(val);
        if (onSelect) onSelect(val);
      }
    });

    // Replace container contents
    container.innerHTML = '';
    container.appendChild(select);
  } catch (err) {
    console.error(LOG_PREFIX + ' Failed to render recipe selector:', err.message);
    container.innerHTML = '<span class="text-red-400 text-xs">Failed to load recipes</span>';
  }
}

/**
 * Wire up existing admin page UI to recipe mode.
 * This maps existing button clicks to recipe operations.
 *
 * @param {Object} config
 * @param {string} config.layerName - 'monsters' | 'shops' | 'vaults' | 'castles'
 * @param {Function} config.getSelectedTemplates - Returns current template selections [{templateId, weight}]
 * @param {Function} [config.onPreviewGenerated] - Callback with preview objects
 * @param {Function} [config.onRecipeActivated] - Callback after activation
 * @param {Function} [config.onError] - Error callback
 */
export function wireAdminPageToRecipe(config) {
  if (!config || !config.layerName || !config.getSelectedTemplates) {
    console.error(LOG_PREFIX + ' wireAdminPageToRecipe: missing required config (layerName, getSelectedTemplates)');
    return;
  }

  if (!isValidLayer(config.layerName)) {
    console.error(LOG_PREFIX + ' wireAdminPageToRecipe: invalid layer "' + config.layerName + '"');
    return;
  }

  const layerName = config.layerName;
  const getSelectedTemplates = config.getSelectedTemplates;
  const onPreviewGenerated = config.onPreviewGenerated || null;
  const onRecipeActivated = config.onRecipeActivated || null;
  const onError = config.onError || null;
  const handleError = onError || function (msg) { console.error(LOG_PREFIX + ' Error:', msg); };

  console.log(LOG_PREFIX + ' Wiring admin page for layer "' + layerName + '"');

  // -- Recipe-mode "Generate" --
  // Saves template weights to the recipe instead of creating objects.
  window.recipeGenerate = async function () {
    try {
      const selections = getSelectedTemplates();
      if (!selections || selections.length === 0) {
        handleError('No templates selected');
        return;
      }

      const success = await saveLayerTemplates(layerName, selections);
      if (!success) {
        handleError('Failed to save layer templates');
        return;
      }

      console.log(LOG_PREFIX + ' Layer "' + layerName + '" saved to recipe');

      // Generate a preview if a callback is provided
      if (onPreviewGenerated) {
        onPreviewGenerated(getPreviewObjects());
      }
    } catch (err) {
      handleError(err.message || err);
    }
  };

  // -- Recipe-mode "Activate" --
  // Sets the recipe to active status.
  window.recipeActivate = async function () {
    try {
      const success = await activateCurrentRecipe();
      if (!success) {
        handleError('Failed to activate recipe');
        return;
      }

      console.log(LOG_PREFIX + ' Recipe activated');

      if (onRecipeActivated) {
        onRecipeActivated(getCurrentRecipe());
      }
    } catch (err) {
      handleError(err.message || err);
    }
  };

  // -- Recipe-mode "Deactivate" --
  window.recipeDeactivate = async function () {
    try {
      const success = await deactivateCurrentRecipe();
      if (!success) {
        handleError('Failed to deactivate recipe');
        return;
      }

      console.log(LOG_PREFIX + ' Recipe deactivated');
    } catch (err) {
      handleError(err.message || err);
    }
  };

  // -- Recipe-mode "Preview" --
  // Generates a viewport preview using the procedural engine.
  window.recipePreview = function (bounds, cities, resolution) {
    try {
      const objects = generatePreview(bounds, cities, resolution);

      if (onPreviewGenerated) {
        onPreviewGenerated(objects);
      }

      return objects;
    } catch (err) {
      handleError(err.message || err);
      return [];
    }
  };

  console.log(LOG_PREFIX + ' Admin page wired. Globals: recipeGenerate(), recipeActivate(), recipeDeactivate(), recipePreview()');
}
