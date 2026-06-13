import { describe, it, expect, vi } from 'vitest';
import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';

const WWW = resolve(__dirname, '../../../www');

describe('Phase 8: auth/ module structure', () => {
  describe('file existence', () => {
    it('www/auth/index.js exists', () => {
      expect(existsSync(resolve(WWW, 'auth/index.js'))).toBe(true);
    });

    it('www/auth/character-selection.js exists', () => {
      expect(existsSync(resolve(WWW, 'auth/character-selection.js'))).toBe(true);
    });

    it('www/auth/character-selection.html exists (renamed from character-selection-ui.html)', () => {
      expect(existsSync(resolve(WWW, 'auth/character-selection.html'))).toBe(true);
    });

    it('www/auth/login.html exists', () => {
      expect(existsSync(resolve(WWW, 'auth/login.html'))).toBe(true);
    });

    it('www/auth/login.js exists', () => {
      expect(existsSync(resolve(WWW, 'auth/login.js'))).toBe(true);
    });

    it('www/core/ui-loader.js exists (moved from auth-ui)', () => {
      expect(existsSync(resolve(WWW, 'core/ui-loader.js'))).toBe(true);
    });
  });

  describe('shims at auth-ui/ for backward compatibility', () => {
    it('www/auth-ui/character-selection.js exists as shim', () => {
      const content = readFileSync(resolve(WWW, 'auth-ui/character-selection.js'), 'utf-8');
      expect(content).toContain("from '../auth/character-selection.js'");
    });

    it('www/auth-ui/ui-loader.js exists as shim', () => {
      const path = resolve(WWW, 'auth-ui/ui-loader.js');
      expect(existsSync(path)).toBe(true);
      const content = readFileSync(path, 'utf-8');
      expect(content).toContain('../core/ui-loader.js');
    });

    it('www/auth-ui/ui-controller.js stays in place (not moved)', () => {
      const content = readFileSync(resolve(WWW, 'auth-ui/ui-controller.js'), 'utf-8');
      expect(content).toContain('showNotification');
    });
  });

  describe('updated references', () => {
    it('core/index.html references ./ui-loader.js (not ../auth-ui/)', () => {
      const content = readFileSync(resolve(WWW, 'core/index.html'), 'utf-8');
      expect(content).not.toContain('src="../auth-ui/ui-loader.js"');
      expect(content).toContain('src="./ui-loader.js"');
    });

    it('core/ui-loader.js fetches from ../auth/character-selection.html', () => {
      const content = readFileSync(resolve(WWW, 'core/ui-loader.js'), 'utf-8');
      expect(content).toContain('../auth/character-selection.html');
      expect(content).not.toContain('../auth-ui/character-selection-ui.html');
    });

    it('auth/character-selection.js fetches from correct path', () => {
      const content = readFileSync(resolve(WWW, 'auth/character-selection.js'), 'utf-8');
      expect(content).not.toContain('../auth-ui/character-selection-ui.html');
    });

    it('auth/character-selection.js imports ui-controller from ../auth-ui/', () => {
      const content = readFileSync(resolve(WWW, 'auth/character-selection.js'), 'utf-8');
      expect(content).toContain("from '../auth-ui/ui-controller.js'");
    });

    it('app.js imports from ../auth/character-selection.js', () => {
      const content = readFileSync(resolve(WWW, 'core/app.js'), 'utf-8');
      expect(content).toContain("from \"../auth/character-selection.js\"");
    });

    it('firebase/auth-service.js redirects to ../auth/login.html', () => {
      const content = readFileSync(resolve(WWW, 'firebase/auth-service.js'), 'utf-8');
      expect(content).toContain('../auth/login.html');
      expect(content).not.toContain('../auth-ui/login.html');
    });

    it('firebase/firebase-init.js redirects to ../auth/login.html', () => {
      const content = readFileSync(resolve(WWW, 'firebase/firebase-init.js'), 'utf-8');
      expect(content).toContain('../auth/login.html');
      expect(content).not.toContain('../auth-ui/login.html');
    });
  });

  describe('auth/index.js barrel exports', () => {
    it('re-exports initCharacterSelection', () => {
      const content = readFileSync(resolve(WWW, 'auth/index.js'), 'utf-8');
      expect(content).toContain('initCharacterSelection');
    });

    it('re-exports selectCharacter', () => {
      const content = readFileSync(resolve(WWW, 'auth/index.js'), 'utf-8');
      expect(content).toContain('selectCharacter');
    });

    it('re-exports loadCharactersList', () => {
      const content = readFileSync(resolve(WWW, 'auth/index.js'), 'utf-8');
      expect(content).toContain('loadCharactersList');
    });
  });

  describe('vitest setup mock paths', () => {
    it('setup.js mocks @www/auth-ui/ui-controller.js (stays until Phase 9)', () => {
      const content = readFileSync(resolve(__dirname, 'setup.js'), 'utf-8');
      expect(content).toContain("@www/auth-ui/ui-controller.js");
    });
  });
});
