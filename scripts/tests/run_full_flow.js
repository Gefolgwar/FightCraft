const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

(async () => {
  console.log("Launching headful browser to verify flow...");
  // Use headful browser to comply with headful mode visual requirement
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();

  const resultsDir = path.join(__dirname, '..', '..', 'docs', 'playwright-test-results');
  if (!fs.existsSync(resultsDir)) {
    fs.mkdirSync(resultsDir, { recursive: true });
  }

  let consoleErrors = [];
  let moduleLoadErrors = [];

  page.on('console', msg => {
    const text = msg.text();
    console.log(`[Browser Console]: [${msg.type()}] ${text}`);
    if (msg.type() === 'error') {
      consoleErrors.push(text);
      if (text.includes('Failed to load resource') || text.includes('Failed to fetch dynamically imported module')) {
        moduleLoadErrors.push(text);
      }
    }
  });

  page.on('pageerror', err => {
    console.error(`[Browser PageError]: ${err.message}`);
    consoleErrors.push(err.message);
    moduleLoadErrors.push(err.message);
  });

  try {
    console.log("1. Navigating to login page...");
    await page.goto('http://localhost:5000/auth/login.html', { waitUntil: 'load' });
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(resultsDir, '1_login_page.png') });

    console.log("2. Attempting to log in...");
    await page.fill('#login-email', 'playwright_test@example.com');
    await page.fill('#login-password', 'password123');
    await page.click('#login-form button[type="submit"]');

    // Wait for either redirect or login error
    await page.waitForTimeout(3000);

    const currentUrl = page.url();
    if (currentUrl.includes('login.html')) {
      console.log("Login failed or stayed on login page. Attempting registration...");
      await page.evaluate(() => {
        if (window.showRegisterForm) window.showRegisterForm();
      });
      await page.waitForTimeout(1000);
      await page.fill('#register-name', 'Playwright Hero');
      await page.fill('#register-email', 'playwright_test@example.com');
      await page.fill('#register-password', 'password123');
      await page.fill('#register-confirm', 'password123');
      await page.click('#register-form button[type="submit"]');

      // Wait for registration to complete and redirect
      await page.waitForTimeout(5000);
    }

    console.log("Redirected URL:", page.url());
    if (page.url().includes('login.html')) {
      throw new Error("Could not log in or register the test user.");
    }

    await page.screenshot({ path: path.join(resultsDir, '2_game_loaded.png') });

    console.log("3. Character Selection Screen...");
    // Check if character selection screen is visible
    const isCharSelectionVisible = await page.evaluate(() => {
      const screen = document.getElementById('character-selection-screen');
      return screen && !screen.classList.contains('hidden');
    });

    if (isCharSelectionVisible) {
      console.log("Character selection is open. Looking for existing characters...");
      const charactersCount = await page.locator('#char-list > div').count();
      if (charactersCount > 0) {
        console.log(`Found ${charactersCount} characters. Selecting the first one...`);
        await page.click('#char-list > div:first-child');
      } else {
        console.log("No characters found. Creating a new one...");
        // Ensure create form is visible
        const isFormHidden = await page.evaluate(() => {
          const form = document.getElementById('char-create-form');
          return form ? form.classList.contains('hidden') : true;
        });

        if (isFormHidden) {
          await page.click('#show-create-btn');
          await page.waitForTimeout(1000);
        }

        await page.fill('#char-name-input', 'Playwright Hero');
        await page.click('.avatar-btn[data-avatar="🧙"]');
        await page.click('#char-create-form button[type="submit"]');
      }
      // Wait for selection to process
      await page.waitForTimeout(4000);
    } else {
      console.log("Auto-loaded character from localStorage or character selection already passed.");
    }

    await page.screenshot({ path: path.join(resultsDir, '3_map_view.png') });

    console.log("4. Map View & Diagnostics...");
    // Verify that the global bridge functions are initialized
    const stateInitialized = await page.evaluate(() => {
      return typeof window.saveGame === 'function' && typeof window.startCombat === 'function';
    });
    console.log("Game state and Map initialized:", stateInitialized);
    if (!stateInitialized) {
      throw new Error("Map or game state failed to initialize.");
    }

    console.log("5. Initiating PvE Combat...");
    // Trigger combat using global function
    await page.evaluate(() => {
      if (typeof window.startCombat === 'function') {
        window.startCombat({
          name: "Training Dummy",
          hp: 100,
          maxHp: 100,
          damage: 5,
          defense: 2,
          level: 1,
          xpReward: "100" // BigInt-like string
        });
      } else {
        throw new Error("window.startCombat is not defined!");
      }
    });

    await page.waitForTimeout(2000);
    await page.screenshot({ path: path.join(resultsDir, '4_combat_view.png') });

    const isCombatScreenVisible = await page.evaluate(() => {
      const screen = document.getElementById('combat-screen');
      return screen && !screen.classList.contains('hidden');
    });
    console.log("Combat screen visible:", isCombatScreenVisible);
    if (!isCombatScreenVisible) {
      throw new Error("Failed to enter combat screen.");
    }

    console.log("6. Testing Combat Action (Attack)...");
    await page.evaluate(() => {
      if (typeof window.selectAttackZone === 'function') {
        window.selectAttackZone('head');
        window.executeAttack();
      } else {
        throw new Error("window.selectAttackZone or window.executeAttack is not defined!");
      }
    });

    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(resultsDir, '5_combat_attacked.png') });

    console.log("7. Fleeing Combat & Cleanup...");
    await page.evaluate(() => {
      if (typeof window.fleeCombat === 'function') {
        window.fleeCombat();
      }
    });
    await page.waitForTimeout(2000);

    console.log("8. Saving Game...");
    await page.evaluate(async () => {
      if (typeof window.saveGame === 'function') {
        await window.saveGame();
      } else {
        throw new Error("window.saveGame is not defined!");
      }
    });
    await page.waitForTimeout(2000);
    await page.screenshot({ path: path.join(resultsDir, '6_game_saved.png') });

    console.log("9. Reviewing final state...");
    if (moduleLoadErrors.length > 0) {
      console.error("❌ Detected module load errors:", moduleLoadErrors);
      throw new Error("Module loading failed during full flow!");
    } else {
      console.log("✅ No module loading or ESM errors detected!");
    }

    console.log("🎉 ALL FLOW TESTS PASSED SUCCESSFULLY!");
  } catch (error) {
    console.error("❌ Flow test failed:", error);
    await page.screenshot({ path: path.join(resultsDir, 'error.png') });
    process.exitCode = 1;
  } finally {
    console.log("Closing browser...");
    await browser.close();
  }
})();
