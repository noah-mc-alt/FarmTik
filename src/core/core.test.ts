import { describe, expect, it, vi } from 'vitest';
import { EventBus } from './events';
import { GameLoop } from './GameLoop';
import { KeyboardActionMap } from './input';
import {
  isValidSnapshot,
  LocalSnapshotPersistence,
  type StorageLike
} from './persistence';
import { createEmptySnapshot, Store } from './stateStore';

class MemoryStorage implements StorageLike {
  private readonly values = new Map<string, string>();
  getItem(key: string): string | null { return this.values.get(key) ?? null; }
  setItem(key: string, value: string): void { this.values.set(key, value); }
  removeItem(key: string): void { this.values.delete(key); }
}

describe('EventBus', () => {
  it('delivers typed payloads and honours off/once', () => {
    const bus = new EventBus();
    const seen: number[] = [];
    const listener = (payload: { paused: boolean }): void => {
      seen.push(payload.paused ? 1 : 0);
    };
    bus.on('game.pauseChanged', listener);
    bus.emit('game.pauseChanged', { paused: true });
    bus.off('game.pauseChanged', listener);
    bus.emit('game.pauseChanged', { paused: false });
    expect(seen).toEqual([1]);

    const once = vi.fn();
    bus.once('game.commandUnhandled', once);
    bus.emit('game.commandUnhandled', { command: { type: 'game.pause', paused: true } });
    bus.emit('game.commandUnhandled', { command: { type: 'game.pause', paused: false } });
    expect(once).toHaveBeenCalledTimes(1);
    expect(bus.listenerCount('game.pauseChanged')).toBe(0);
  });

  it('isolates a throwing listener from other listeners', () => {
    const bus = new EventBus();
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const seen: string[] = [];
    bus.on('core.error', () => { throw new Error('bad listener'); });
    bus.on('core.error', (payload) => seen.push((payload as { message: string }).message));
    expect(() => bus.emit('core.error', { source: 'test', message: 'ok' })).not.toThrow();
    expect(seen).toEqual(['ok']);
    error.mockRestore();
  });
});

describe('GameLoop', () => {
  it('runs 20 Hz fixed steps, interpolates renders and respects pause', () => {
    let clock = 0;
    let scheduled: ((nowMs: number) => void) | null = null;
    const steps: number[] = [];
    const renders: number[] = [];
    const lag = vi.fn();
    const loop = new GameLoop({
      now: () => clock,
      raf: (cb) => { scheduled = cb; return 1; },
      caf: () => undefined,
      onFixedStep: (_dt, simulatedAtMs) => steps.push(simulatedAtMs),
      onRender: (alpha) => renders.push(alpha),
      onLag: lag
    });

    loop.start();
    expect(scheduled).not.toBeNull();
    loop.tick(0);
    loop.tick(50);
    loop.tick(120);
    expect(steps).toEqual([50, 100]);
    expect(loop.simulatedAtMs).toBe(100);
    expect(loop.stats.frames).toBe(3);
    expect(renders[2]).toBeCloseTo(0.4);

    loop.setPaused(true);
    loop.tick(170);
    expect(steps).toEqual([50, 100]);
    expect(renders).toHaveLength(4);

    clock = 170;
    loop.setPaused(false);
    clock = 220;
    loop.tick(220);
    expect(loop.simulatedAtMs).toBe(150);
    expect(lag).not.toHaveBeenCalled();
    loop.stop();
    expect(loop.isRunning).toBe(false);
  });
});

describe('KeyboardActionMap', () => {
  it('maps key codes to actions and consumes press edges', () => {
    const target = new EventTarget();
    const input = new KeyboardActionMap({ target });
    expect(input.attach()).toBe(true);
    const press = vi.fn();
    input.onPress('togglePause', press);
    const event = new Event('keydown') as Event & { code: string; repeat: boolean };
    Object.assign(event, { code: 'KeyP', repeat: false });
    target.dispatchEvent(event);
    expect(input.isDown('togglePause')).toBe(true);
    expect(press).toHaveBeenCalledTimes(1);
    expect(input.wasPressed('togglePause')).toBe(true);
    expect(input.wasPressed('togglePause')).toBe(false);
    const release = new Event('keyup') as Event & { code: string };
    Object.assign(release, { code: 'KeyP' });
    target.dispatchEvent(release);
    expect(input.isDown('togglePause')).toBe(false);
    input.dispose();
  });
});

describe('persistence', () => {
  it('validates schema version and round-trips snapshots', () => {
    const storage = new MemoryStorage();
    const persistence = new LocalSnapshotPersistence(storage);
    expect(persistence.load()).toBeNull();
    const snapshot = { ...createEmptySnapshot(), credits: 250, simulatedAtMs: 1000 };
    expect(isValidSnapshot(snapshot)).toBe(true);
    persistence.save(snapshot);
    expect(persistence.load()).toEqual(snapshot);

    storage.setItem('farmtik.save.v1', JSON.stringify({ ...snapshot, version: 99 }));
    expect(persistence.load()).toBeNull();
    expect(storage.getItem('farmtik.save.v1')).toBeNull();
    expect(() => persistence.save({ ...snapshot, credits: Number.NaN })).toThrow();
  });
});

describe('Store', () => {
  it('publishes snapshots, routes commands and persists changes', () => {
    const bus = new EventBus();
    const storage = new MemoryStorage();
    const store = new Store(bus, new LocalSnapshotPersistence(storage));
    const listener = vi.fn();
    const snapshotListener = vi.fn();
    const unhandled = vi.fn();
    store.subscribe(listener);
    bus.on('game.snapshotChanged', snapshotListener);
    bus.on('game.commandUnhandled', unhandled);

    const pause = vi.fn((command: { type: string }) => command.type === 'game.pause');
    const disposePause = store.registerCommandHandler(pause as never);
    store.dispatch({ type: 'game.pause', paused: true });
    expect(pause).toHaveBeenCalledTimes(1);

    const next = { ...store.getSnapshot(), credits: 10, simulatedAtMs: 100 };
    store.update(() => next);
    expect(store.getSnapshot()).toBe(next);
    expect(listener).toHaveBeenCalledWith(next);
    expect(snapshotListener).toHaveBeenCalledWith(next, expect.anything());
    expect(JSON.parse(storage.getItem('farmtik.save.v1') ?? '{}').credits).toBe(10);

    store.dispatch({ type: 'viewer.effect', viewerId: 'v1', effect: 'boost' });
    expect(unhandled).toHaveBeenCalledTimes(1);
    expect(() => store.replace({ ...next, credits: -1 })).not.toThrow();
    expect(() => store.replace({ ...next, version: 2 as 1 })).toThrow();
    disposePause();
    store.dispose();
  });
});
