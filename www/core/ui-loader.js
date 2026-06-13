// Unified UI Templates Loader
// Automatically loads and injects game HTML templates into the page at startup

(async function loadAllUITemplates() {
    console.log('🎭 Loading UI Templates...');

    // Expose a promise so modules can wait for UI templates to be fully loaded if needed
    window.uiLoaded = (async () => {
        const templates = [
            { path: '../ui/hud.html', targetId: 'game-container' },
            { path: '../ui/online-players.html', targetId: 'game-container' },
            { path: '../ui/panels.html', targetId: 'body' },
            { path: '../player/player-panel.html', targetId: 'body' },
            { path: '../combat/combat.html', targetId: 'body' }
        ];

        // 1. Load standard templates
        for (const t of templates) {
            try {
                const response = await fetch(t.path);
                if (!response.ok) {
                    throw new Error(`Failed to load ${t.path}: ${response.statusText}`);
                }
                const html = await response.text();
                const temp = document.createElement('div');
                temp.innerHTML = html;

                const target = t.targetId === 'body' ? document.body : document.getElementById(t.targetId);
                if (target) {
                    // Append all children of the temporary element to the target
                    while (temp.firstChild) {
                        target.appendChild(temp.firstChild);
                    }
                    console.log(`✅ Loaded template: ${t.path}`);
                } else {
                    console.warn(`⚠️ Target container #${t.targetId} not found for template ${t.path}`);
                }
            } catch (error) {
                console.error(`❌ Error loading template ${t.path}:`, error);
            }
        }

        // 2. Load character selection UI (with special placement logic)
        try {
            const response = await fetch('../auth/character-selection.html');
            if (!response.ok) {
                throw new Error(`Failed to load character selection: ${response.statusText}`);
            }
            const html = await response.text();
            const temp = document.createElement('div');
            temp.innerHTML = html;

            // Extract character selection screen
            const charScreen = temp.querySelector('#character-selection-screen');
            if (charScreen) {
                // Insert as first child of body (before everything else)
                document.body.insertBefore(charScreen, document.body.firstChild);
                console.log('✅ Character Selection Screen loaded');
            } else {
                console.warn('⚠️ Character Selection Screen not found in UI file');
            }

            // Extract multiplayer panel
            const mpPanel = temp.querySelector('#multiplayer-panel');
            if (mpPanel) {
                const gameContainer = document.getElementById('game-container');
                if (gameContainer) {
                    gameContainer.appendChild(mpPanel);
                    console.log('✅ Multiplayer Panel loaded');
                } else {
                    // Fallback delay if game-container is not parsed yet
                    setTimeout(() => {
                        const container = document.getElementById('game-container');
                        if (container) {
                            container.appendChild(mpPanel);
                            console.log('✅ Multiplayer Panel loaded (delayed)');
                        }
                    }, 100);
                }
            }
        } catch (error) {
            console.error('❌ Failed to load Character Selection UI:', error);
        }

        console.log('✨ All UI templates loaded successfully');
    })();

    await window.uiLoaded;
})();
