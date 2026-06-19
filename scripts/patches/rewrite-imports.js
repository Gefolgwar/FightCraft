const fs = require('fs');
const path = require('path');

const projectRoot = 'D:\\Project\\FightCraft';
const wwwDir = path.resolve(projectRoot, 'www');

const SHIM_MAPPINGS = {
  // core shims
  'core/gameState.js': 'player/index.js',
  'core/random.js': 'shared/index.js',
  'core/h3-spatial.js': 'procedural/index.js',
  'core/h3-territory.js': 'procedural/index.js',
  'core/territory-math.js': 'procedural/index.js',
  'core/procedural-engine.js': 'procedural/index.js',
  'core/procedural-engine-v2.js': 'procedural/index.js',
  'core/procedural-world-renderer.js': 'procedural/index.js',
  'core/zone-engine.js': 'procedural/index.js',

  // gameplay shims
  'gameplay/data.js': 'world/index.js',
  'gameplay/monsters.js': 'world/index.js',
  'gameplay/sync-engine.js': 'world/index.js',
  'gameplay/battle-logic.js': 'combat/index.js',
  'gameplay/pvp.js': 'combat/index.js',
  'gameplay/groups.js': 'combat/index.js',
  'gameplay/combat.js': 'combat/index.js',
  'gameplay/snapshot-recipe.js': 'world/index.js',
  'gameplay/snapshot-stats.js': 'world/index.js',
  'gameplay/zone-generator.js': 'procedural/index.js',
  'gameplay/world-merge.js': 'world/index.js',
  'gameplay/world-cities-loader.js': 'world/index.js',
  'gameplay/world_cities.js': 'world/index.js',

  // firebase shims
  'firebase/firebase-service.js': 'firebase/index.js',
  'firebase/snapshot-service.js': 'world/index.js',

  // auth-ui shims
  'auth-ui/ui-controller.js': 'ui/index.js',
  'auth-ui/character-selection.js': 'auth/index.js',
  'auth-ui/ui-loader.js': 'core/ui-loader.js',

  // map shims
  'map/procedural-map-ui.js': 'admin/procedural-map-ui.js',
  'map/map.js': 'map/index.js'
};

function getFiles(dir, files_ = []) {
  const files = fs.readdirSync(dir);
  for (const i in files) {
    const name = path.join(dir, files[i]);
    if (fs.statSync(name).isDirectory()) {
      if (files[i] === 'node_modules' || files[i] === '.git') continue;
      getFiles(name, files_);
    } else {
      if (name.endsWith('.js') || name.endsWith('.mjs') || name.endsWith('.html')) {
        files_.push(name);
      }
    }
  }
  return files_;
}

function processFile(filePath) {
  let content = fs.readFileSync(filePath, 'utf8');
  let changed = false;

  const patterns = [
    {
      regex: /(from|import)\s+(['"])([^'"]+)\2/g,
      replaceFn: (match, p1, p2, p3) => {
        const newPath = resolveAndMap(filePath, p3);
        if (newPath) {
          changed = true;
          return `${p1} ${p2}${newPath}${p2}`;
        }
        return match;
      }
    },
    {
      regex: /import\s*\(\s*(['"])([^'"]+)\1\s*\)/g,
      replaceFn: (match, p1, p2) => {
        const newPath = resolveAndMap(filePath, p2);
        if (newPath) {
          changed = true;
          return `import(${p1}${newPath}${p1})`;
        }
        return match;
      }
    }
  ];

  for (const pattern of patterns) {
    content = content.replace(pattern.regex, pattern.replaceFn);
  }

  if (changed) {
    fs.writeFileSync(filePath, content, 'utf8');
    console.log(`Updated imports in: ${filePath}`);
  }
}

function resolveAndMap(filePath, importPath) {
  if (typeof importPath !== 'string') return null;
  if (importPath.startsWith('http://') || importPath.startsWith('https://')) return null;

  let absoluteTarget;
  let isAlias = false;

  if (importPath.startsWith('@www/')) {
    isAlias = true;
    absoluteTarget = path.resolve(wwwDir, importPath.substring(5));
  } else {
    if (!importPath.startsWith('.') && !importPath.startsWith('/') && !path.isAbsolute(importPath)) return null;
    const fileDir = path.dirname(filePath);
    absoluteTarget = path.resolve(fileDir, importPath);
  }

  if (absoluteTarget.startsWith(wwwDir)) {
    const relativeToWww = path.relative(wwwDir, absoluteTarget).replace(/\\/g, '/');
    if (SHIM_MAPPINGS[relativeToWww]) {
      const mappedTargetRelative = SHIM_MAPPINGS[relativeToWww];
      if (isAlias) {
        return '@www/' + mappedTargetRelative;
      }
      const newAbsoluteTarget = path.resolve(wwwDir, mappedTargetRelative);
      let newRelative = path.relative(path.dirname(filePath), newAbsoluteTarget).replace(/\\/g, '/');
      if (!newRelative.startsWith('.')) {
        newRelative = './' + newRelative;
      }
      return newRelative;
    }
  }
  return null;
}

const foldersToProcess = [
  path.join(projectRoot, 'www'),
  path.join(projectRoot, 'scripts')
];

foldersToProcess.forEach(folder => {
  if (fs.existsSync(folder)) {
    const files = getFiles(folder);
    files.forEach(processFile);
  }
});

console.log('Finished updating imports!');
