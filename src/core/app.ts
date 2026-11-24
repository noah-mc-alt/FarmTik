import type { GameSnapshot } from '../types';
import type { TikTokBridgeApi, TikTokBridgeConfig } from '../net/tiktokBridge';
import { TikTokBridge as NetTikTokBridge } from '../net/tiktokBridge';
import { EventBus, type GameEventBus } from './events';
import { GameLoop } from './GameLoop';
import { KeyboardActionMap, type InputActionMap } from './input';
import {
  LocalSnapshotPersistence,
  type SnapshotPersistence
} from './persistence';
import {
  Store,
  type GameStateStoreExtended
} from './stateStore';

export interface WorldModule {
  readonly id: string;
  init(ctx: FarmTikContext): void;
  render?(alpha: number, frameMs: number): void;
  resize?(width: number, height: number): void;
  dispose?(): void;
}

export interface GameplayModule {
  readonly id: string;
  init(ctx: FarmTikContext): void;
  step?(dtMs: number, simulatedAtMs: number): void;
  dispose?(): void;
}

export interface UiModule {
  readonly id: string;
  init(ctx: FarmTikContext): void;
  render?(alpha: number, frameMs: number): void;
  dispose?(): void;
}

/** Everything a world / gameplay / UI module is allowed to depend on. */
export interface FarmTikContext {
  readonly bus: GameEventBus;
  readonly store: GameStateStoreExtended;
  readonly input: InputActionMap;
  readonly loop: GameLoop;
  readonly bridge: TikTokBridgeApi;
  readonly viewport: HTMLElement;
  readonly uiRoot: HTMLElement;
  readonly app: FarmTikApp;
}

export interface FarmTikApp {
  context: FarmTikContext;
  readonly started: boolean;
  registerWorld(module: WorldModule): void;
  registerGameplay(module: GameplayModule): void;
  registerUI(module: UiModule): void;
  start(): Promise<void>;
  stop(): void;
}

export interface CreateAppOptions {
  viewport?: HTMLElement;
  uiRoot?: HTMLElement;
  /** Pass null to disable persistence. Default: localStorage. */
  persistence?: SnapshotPersistence | null;
  bridgeConfig?: TikTokBridgeConfig;
  stepMs?: number;
  now?: () => number;
}

type ModuleKind = 'world' | 'gameplay' | 'ui';

function makeRoot(host: HTMLElement, id: string, cssText: string): HTMLElement {
  let element = host.ownerDocument.getElementById(id);
  if (!element) {
    element = host.ownerDocument.createElement('div');
    element.id = id;
    element.setAttribute('style', cssText);
    host.appendChild(element);
  }
  return element;
}

function resolveRoots(): { viewport: HTMLElement; uiRoot: HTMLElement } {
  if (typeof document === 'undefined') {
    throw new Error('createFarmTikApp: pass viewport and uiRoot when running without a DOM');
  }
  const host = document.getElementById('app') ?? document.body;
  return {
    viewport: makeRoot(host, 'farmtik-viewport', 'position:fixed;inset:0;z-index:0;overflow:hidden'),
    uiRoot: makeRoot(host, 'farmtik-ui', 'position:fixed;inset:0;z-index:10;pointer-events:none')
  };
}





/**
 * Composition root. World, gameplay and UI are registered through this API;
 * no not-yet-existing module is imported statically, so the build stays green
 * while the other teams work in parallel.
 */
export function createFarmTikApp(options: CreateAppOptions = {}): FarmTikApp {
  const roots = options.viewport && options.uiRoot
    ? { viewport: options.viewport, uiRoot: options.uiRoot }
    : resolveRoots();
  const bus: GameEventBus = new EventBus();
  const persistence = options.persistence === undefined
    ? new LocalSnapshotPersistence()
    : options.persistence;
  const store = new Store(bus, persistence);
  const input = new KeyboardActionMap();
  const bridge: TikTokBridgeApi = new NetTikTokBridge(bus, options.bridgeConfig ?? {});

  const worlds: WorldModule[] = [];
  const gameplay: GameplayModule[] = [];
  const uis: UiModule[] = [];
  let started = false;
  let disposed = false;
  let disposePauseHandler: (() => void) | null = null;
  let disposePauseInput: (() => void) | null = null;
  let resizeListener: (() => void) | null = null;

  const loop = new GameLoop({
    stepMs: options.stepMs,
    now: options.now,
    onFixedStep: (dtMs, simulatedAtMs) => {
      for (const module of gameplay) {
        try {
          module.step?.(dtMs, simulatedAtMs);
        } catch (error) {
          bus.emit('core.error', { source: `gameplay:${module.id}`, message: String(error) });
        }
      }
    },
    onRender: (alpha, frameMs) => {
      for (const module of worlds) {
        try {
          module.render?.(alpha, frameMs);
        } catch (error) {
          bus.emit('core.error', { source: `world:${module.id}`, message: String(error) });
        }
      }
      for (const module of uis) {
        try {
          module.render?.(alpha, frameMs);
        } catch (error) {
          bus.emit('core.error', { source: `ui:${module.id}`, message: String(error) });
        }
      }
      input.endFrame();
    },
    onLag: (skippedSteps) => {
      bus.emit('core.error', {
        source: 'gameLoop',
        message: `simulation fell behind by ${skippedSteps} step(s)`
      });
    }
  });

  function add<T extends { id: string }>(list: T[], module: T, kind: ModuleKind): void {
    if (list.some((existing) => existing.id === module.id)) return;
    list.push(module);
    if (started) {
      try {
        (module as unknown as { init(ctx: FarmTikContext): void }).init(context);
      } catch (error) {
        bus.emit('core.error', { source: `${kind}:${module.id}`, message: String(error) });
      }
      if (kind === 'world') resizeCurrentWorlds();
    }
  }

  function resizeCurrentWorlds(): void {
    const doc = roots.viewport.ownerDocument;
    const width = roots.viewport.clientWidth || doc.defaultView?.innerWidth || 0;
    const height = roots.viewport.clientHeight || doc.defaultView?.innerHeight || 0;
    for (const module of worlds) {
      try {
        module.resize?.(width, height);
      } catch (error) {
        bus.emit('core.error', { source: `world:${module.id}`, message: String(error) });
      }
    }
  }

  const app: FarmTikApp = {
    context: null as unknown as FarmTikContext,
    get started() { return started; },
    registerWorld: (module) => add(worlds, module, 'world'),
    registerGameplay: (module) => add(gameplay, module, 'gameplay'),
    registerUI: (module) => add(uis, module, 'ui'),

    async start(): Promise<void> {
      if (started || disposed) return;
      started = true;
      input.attach();
      loop.setSimulatedAtMs(store.getSnapshot().simulatedAtMs);

      disposePauseHandler = store.registerCommandHandler((command) => {
        if (command.type !== 'game.pause') return false;
        loop.setPaused(command.paused);
        bus.emit('game.pauseChanged', { paused: command.paused });
        return true;
      });
      disposePauseInput = input.onPress('togglePause', () => {
        store.dispatch({ type: 'game.pause', paused: !loop.paused });
      });

      resizeListener = () => resizeCurrentWorlds();
      roots.viewport.ownerDocument.defaultView?.addEventListener('resize', resizeListener);

      // Modules are registered explicitly before start() by src/main.ts.

      for (const module of worlds) module.init(context);
      for (const module of gameplay) module.init(context);
      for (const module of uis) module.init(context);
      resizeCurrentWorlds();
      loop.start();
    },

    stop(): void {
      if (disposed) return;
      loop.stop();
      input.dispose();
      disposePauseHandler?.();
      disposePauseInput?.();
      if (resizeListener) {
        roots.viewport.ownerDocument.defaultView?.removeEventListener('resize', resizeListener);
      }
      for (const module of [...uis, ...gameplay, ...worlds]) {
        try {
          (module as { dispose?: () => void }).dispose?.();
        } catch (error) {
          bus.emit('core.error', { source: 'shutdown', message: String(error) });
        }
      }
      store.dispose();
      bridge.dispose();
      worlds.length = 0;
      gameplay.length = 0;
      uis.length = 0;
      started = false;
      disposed = true;
    }
  };

  const context: FarmTikContext = {
    bus,
    store,
    input,
    loop,
    bridge,
    viewport: roots.viewport,
    uiRoot: roots.uiRoot,
    app
  };
  app.context = context;
  return app;
}

export type { GameSnapshot };
