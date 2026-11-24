import type { GameCommand, GameSnapshot, GameStateStore } from '../types';
import type { GameEventBus } from './events';
import { isValidSnapshot } from './persistence';
import type { SnapshotPersistence } from './persistence';

export function createEmptySnapshot(): GameSnapshot {
  return { version: 1, simulatedAtMs: 0, fields: [], machines: [], credits: 0 };
}

/** Return true to mark a command as handled; false/undefined leaves it unhandled. */
export type CommandHandler = (command: GameCommand) => boolean | void;

export interface GameStateStoreExtended extends GameStateStore {
  /** Publish a whole new authoritative snapshot; gameplay owns the simulation. */
  update(updater: (current: GameSnapshot) => GameSnapshot): void;
  replace(snapshot: GameSnapshot): void;
  registerCommandHandler(handler: CommandHandler): () => void;
  setPersistence(persistence: SnapshotPersistence | null): void;
  dispose(): void;
}

/**
 * Snapshot store: immutable publication, command routing and schema-versioned
 * persistence. UI reads snapshots and dispatches commands; it never mutates.
 */
export class Store implements GameStateStoreExtended {
  private snapshot: GameSnapshot;
  private persistence: SnapshotPersistence | null;
  private readonly listeners = new Set<(snapshot: GameSnapshot) => void>();
  private readonly handlers = new Set<CommandHandler>();
  private disposed = false;

  constructor(
    private readonly bus: GameEventBus,
    persistence: SnapshotPersistence | null = null
  ) {
    this.persistence = persistence;
    if (persistence) {
      try {
        this.snapshot = persistence.load() ?? createEmptySnapshot();
      } catch (error) {
        this.snapshot = createEmptySnapshot();
        this.bus.emit('game.persistenceError', {
          operation: 'load',
          reason: String(error)
        });
      }
    } else {
      this.snapshot = createEmptySnapshot();
    }
  }

  getSnapshot(): GameSnapshot { return this.snapshot; }

  subscribe(listener: (snapshot: GameSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  dispatch(command: GameCommand): void {
    if (this.disposed) return;
    this.bus.emit('game.command', command);
    let handled = false;
    for (const handler of [...this.handlers]) {
      try {
        if (handler(command) === true) handled = true;
      } catch (error) {
        this.bus.emit('core.error', { source: 'commandHandler', message: String(error) });
      }
    }
    if (!handled) this.bus.emit('game.commandUnhandled', { command });
  }

  update(updater: (current: GameSnapshot) => GameSnapshot): void {
    this.replace(updater(this.snapshot));
  }

  replace(snapshot: GameSnapshot): void {
    if (this.disposed) return;
    if (!isValidSnapshot(snapshot)) throw new Error('refusing an invalid GameSnapshot');
    if (snapshot === this.snapshot) return;
    this.snapshot = snapshot;

    for (const listener of [...this.listeners]) {
      try {
        listener(snapshot);
      } catch (error) {
        this.bus.emit('core.error', { source: 'snapshotListener', message: String(error) });
      }
    }

    if (this.persistence) {
      try {
        this.persistence.save(snapshot);
      } catch (error) {
        this.bus.emit('game.persistenceError', { operation: 'save', reason: String(error) });
      }
    }
    this.bus.emit('game.snapshotChanged', snapshot);
  }

  registerCommandHandler(handler: CommandHandler): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  setPersistence(persistence: SnapshotPersistence | null): void {
    this.persistence = persistence;
  }

  dispose(): void {
    this.disposed = true;
    this.listeners.clear();
    this.handlers.clear();
  }
}
