const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

(async () => {
  const resultsDir = path.join(process.cwd(), 'docs', 'playwright-test-results');
  fs.mkdirSync(resultsDir, { recursive: true });

  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const events = [];

  page.on('console', msg => events.push(`[console:${msg.type()}] ${msg.text()}`));
  page.on('pageerror', err => events.push(`[pageerror] ${err.message}`));
  page.on('dialog', async dialog => {
    events.push(`[dialog:${dialog.type()}] ${dialog.message()}`);
    await dialog.dismiss();
  });

  await page.goto('http://localhost:5000/auth/login.html', { waitUntil: 'domcontentloaded' });
  await page.fill('#login-email', 'playwright_test@example.com');
  await page.fill('#login-password', 'password123');
  await page.click('#login-form button[type="submit"]');
  await page.waitForTimeout(5000);

  await page.goto('http://localhost:5000/core/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(8000);

  if (await page.locator('#character-selection-screen:not(.hidden)').count()) {
    events.push('[character] character selection visible');
    const firstCharacter = page.locator('#char-list > div').first();
    if (await firstCharacter.count()) {
      await firstCharacter.click();
      events.push('[character] selected existing character');
      await page.waitForTimeout(8000);
    }
  }

  const state = await page.evaluate(() => ({
    url: location.href,
    hasSettingsButton: !!document.querySelector('[data-action="open-menu"][data-menu="settings"]'),
    hasCharacterScreen: !!document.querySelector('#character-selection-screen:not(.hidden)'),
    hasLoading: !!document.querySelector('#loading-screen:not(.hidden)'),
    bodyText: document.body.innerText.slice(0, 500),
  }));
  events.push(`[state] ${JSON.stringify(state)}`);

  if (!state.hasSettingsButton) {
    await page.screenshot({ path: path.join(resultsDir, 'settings-runtime-check-blocked.png'), fullPage: true }).catch(() => {});
    const outputPath = path.join(resultsDir, 'settings-runtime-check.log');
    fs.writeFileSync(outputPath, events.join('\n'), 'utf8');
    console.log(events.join('\n'));
    throw new Error('Settings menu button was not reachable in the running app');
  }

  if (state.hasCharacterScreen) {
    events.push('[character] no existing character selected; hiding selection overlay to exercise the settings surface without creating Firebase data');
    await page.evaluate(() => document.getElementById('character-selection-screen')?.classList.add('hidden'));
  }

  await page.locator('[data-action="open-menu"][data-menu="settings"]').click();
  await page.waitForTimeout(500);

  const panelVisible = await page.locator('#settings-panel:not(.hidden)').count();
  events.push(`[settings-panel-visible] ${panelVisible}`);

  const toggleIds = ['sound', 'notifications', 'fog', 'vibration'];
  for (const id of toggleIds) {
    const before = await page.locator(`#${id}-toggle`).evaluate((el, setting) => ({
      cls: el.className,
      state: window.gameState?.settings?.[setting],
    }), id);
    await page.locator(`#${id}-toggle`).click();
    await page.waitForTimeout(150);
    const after = await page.locator(`#${id}-toggle`).evaluate((el, setting) => ({
      cls: el.className,
      state: window.gameState?.settings?.[setting],
      fogDisplay: document.getElementById('fog')?.style.display || '',
    }), id);
    events.push(`[toggle:${id}] before=${JSON.stringify(before)} after=${JSON.stringify(after)}`);
  }

  const adminSettingsVisible = await page.locator('#admin-only-settings:not(.hidden)').count();
  events.push(`[admin-settings-visible] ${adminSettingsVisible}`);

  await page.locator('[data-action="reset-game"]').click();
  await page.waitForTimeout(300);
  events.push('[reset-game] clicked; confirm dialog dismissed');

  await page.screenshot({ path: path.join(resultsDir, 'settings-runtime-check.png'), fullPage: true });
  events.push(`[screenshot] ${path.join(resultsDir, 'settings-runtime-check.png')}`);

  const outputPath = path.join(resultsDir, 'settings-runtime-check.log');
  fs.writeFileSync(outputPath, events.join('\n'), 'utf8');
  console.log(events.join('\n'));
  console.log(`Wrote ${outputPath}`);

  await browser.close();
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
