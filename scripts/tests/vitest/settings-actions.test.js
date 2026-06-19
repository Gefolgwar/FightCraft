/**
 * @vitest-environment happy-dom
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { gameState } from '@www/player/index.js';
import { toggleSetting } from '@www/ui/panels.js';
import { logout } from '@www/firebase/index.js';

describe('settings panel actions', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <div id="fog"></div>
      <div id="sound-toggle" class="toggle-btn on"><div class="knob"></div></div>
      <div id="notifications-toggle" class="toggle-btn on"><div class="knob"></div></div>
      <div id="settings-panel">
        <div data-action="toggle-setting" data-setting="sound" id="settings-sound-action"></div>
        <button data-action="logout" id="settings-logout"></button>
        <button data-action="open-url" data-url="../admin/admin.html" id="settings-open-admin"></button>
      </div>
    `;
    gameState.settings = { sound: true, notifications: true, fog: true, vibration: true };
    logout.mockClear();
  });

  it('toggles settings state and visual classes', () => {
    toggleSetting('sound');

    expect(gameState.settings.sound).toBe(false);
    expect(document.getElementById('sound-toggle').classList.contains('off')).toBe(true);
    expect(document.getElementById('sound-toggle').classList.contains('on')).toBe(false);
  });

  it('ignores missing setting keys instead of creating accidental settings', () => {
    toggleSetting(undefined);

    expect(Object.keys(gameState.settings)).toEqual(['sound', 'notifications', 'fog', 'vibration']);
  });

  it('delegates logout button clicks', async () => {
    document.getElementById('settings-logout').click();

    await vi.waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
  });

  it('delegates admin link button clicks', () => {
    document.getElementById('settings-open-admin').click();

    expect(window.location.href).toContain('/admin/admin.html');
  });
});
