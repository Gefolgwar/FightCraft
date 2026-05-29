// Shim — re-exports from world/ module for backward compatibility.
// New code should import from '../world/index.js' directly.
export {
  DEFAULT_DENSITY_RATIOS,
  DEFAULT_H3_RESOLUTION,
  validateRecipe,
  createRecipe,
  loadRecipe,
  loadActiveRecipe,
  updateRecipe,
  activateRecipe,
  deactivateRecipe,
  listRecipes,
  duplicateRecipe,
  addTemplateToLayer,
  removeTemplateFromLayer,
  updateTemplateWeight,
} from '../world/snapshot-recipe.js';
