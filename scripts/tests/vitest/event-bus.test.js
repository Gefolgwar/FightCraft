/**
 * FightCraft — Event Bus Tests
 *
 * Tests for www/core/event-bus.js:
 *   1. Core API — on, off, emit, once
 *   2. All 9 event names can be emitted and subscribed to
 *
 * Run: npx vitest run
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { bus } from '@www/core/event-bus.js';

// ═══════════════════════════════════════════════════════════════
//  1. Core EventBus API
// ═══════════════════════════════════════════════════════════════
describe('EventBus Core API', () => {
  it('exports a bus singleton', () => {
    expect(bus).toBeDefined();
    expect(typeof bus.on).toBe('function');
    expect(typeof bus.off).toBe('function');
    expect(typeof bus.emit).toBe('function');
    expect(typeof bus.once).toBe('function');
  });

  it('on() subscribes and emit() delivers data', () => {
    const handler = vi.fn();
    bus.on('test:basic', handler);

    bus.emit('test:basic', { value: 42 });

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith({ value: 42 });

    bus.off('test:basic', handler);
  });

  it('on() returns an unsubscribe function', () => {
    const handler = vi.fn();
    const unsub = bus.on('test:unsub', handler);

    unsub();
    bus.emit('test:unsub', {});

    expect(handler).not.toHaveBeenCalled();
  });

  it('off() removes a specific listener', () => {
    const handler = vi.fn();
    bus.on('test:off', handler);

    bus.off('test:off', handler);
    bus.emit('test:off', {});

    expect(handler).not.toHaveBeenCalled();
  });

  it('once() fires only once then auto-removes', () => {
    const handler = vi.fn();
    bus.once('test:once', handler);

    bus.emit('test:once', 'first');
    bus.emit('test:once', 'second');

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith('first');
  });

  it('emit() does not throw for events with no listeners', () => {
    expect(() => bus.emit('test:nolisteners', {})).not.toThrow();
  });

  it('emit() catches errors in handlers without breaking other listeners', () => {
    const badHandler = vi.fn(() => { throw new Error('boom'); });
    const goodHandler = vi.fn();

    bus.on('test:error', badHandler);
    bus.on('test:error', goodHandler);

    // Should not throw
    expect(() => bus.emit('test:error', 'data')).not.toThrow();

    expect(badHandler).toHaveBeenCalledTimes(1);
    expect(goodHandler).toHaveBeenCalledTimes(1);

    bus.off('test:error', badHandler);
    bus.off('test:error', goodHandler);
  });

  it('supports multiple listeners on the same event', () => {
    const h1 = vi.fn();
    const h2 = vi.fn();
    const h3 = vi.fn();

    bus.on('test:multi', h1);
    bus.on('test:multi', h2);
    bus.on('test:multi', h3);

    bus.emit('test:multi', 'payload');

    expect(h1).toHaveBeenCalledWith('payload');
    expect(h2).toHaveBeenCalledWith('payload');
    expect(h3).toHaveBeenCalledWith('payload');

    bus.off('test:multi', h1);
    bus.off('test:multi', h2);
    bus.off('test:multi', h3);
  });
});

// ═══════════════════════════════════════════════════════════════
//  2. All 9 Event Names — emit + subscribe round-trip
// ═══════════════════════════════════════════════════════════════
describe('All 9 Runtime Events', () => {
  const EVENTS = [
    { name: 'player:stats-changed',      payload: { maxHp: 200, derivedDamage: 15 } },
    { name: 'player:inventory-changed',   payload: { equipment: {}, inventory: [] } },
    { name: 'player:save-requested',      payload: { userId: 'u1', characterId: 'c1', data: {} } },
    { name: 'combat:started',             payload: { monster: { name: 'Goblin' }, isStatic: true } },
    { name: 'combat:ended',               payload: { result: 'victory', monster: { name: 'Goblin' } } },
    { name: 'map:position-updated',       payload: { lat: 52.5, lng: 13.4 } },
    { name: 'world:monsters-loaded',      payload: { count: 42, source: 'firebase' } },
    { name: 'auth:character-selected',    payload: { characterId: 'c1', characterData: {} } },
    { name: 'ui:notify',                  payload: { message: 'Hello', type: 'success' } },
  ];

  it.each(EVENTS)(
    'event "$name" can be emitted and received with correct payload',
    ({ name, payload }) => {
      const handler = vi.fn();
      const unsub = bus.on(name, handler);

      bus.emit(name, payload);

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler).toHaveBeenCalledWith(payload);

      unsub();
    }
  );

  it('events do not cross-talk between different event names', () => {
    const statsHandler = vi.fn();
    const combatHandler = vi.fn();

    const unsub1 = bus.on('player:stats-changed', statsHandler);
    const unsub2 = bus.on('combat:started', combatHandler);

    bus.emit('player:stats-changed', { hp: 100 });

    expect(statsHandler).toHaveBeenCalledTimes(1);
    expect(combatHandler).not.toHaveBeenCalled();

    unsub1();
    unsub2();
  });
});
