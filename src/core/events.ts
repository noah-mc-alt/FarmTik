import type {
  DomainEvent,
  FieldStageChangedPayload,
  GameCommand,
  GameSnapshot,
  MachineStatusChangedPayload,
  TikTokInboundEvent,
  Vec3,
} from '../types';

/**
 * Events shared across module boundaries. Module-local events may use other
 * names; the index signature keeps the bus open without faking contract types.
 */
export interface GameEventMap {
  'field.stageChanged': FieldStageChangedPayload;
  'machine.statusChanged': MachineStatusChangedPayload;
  'viewer.eventReceived': TikTokInboundEvent;
  'viewer.eventRejected': { reason: string };
  'viewer.joined': { viewerId: string; displayName: string; machineId: string; fieldId: string; job: string };
  'game.snapshotChanged': GameSnapshot;
  'game.command': GameCommand;
  'game.commandUnhandled': { command: GameCommand };
  'game.pauseChanged': { paused: boolean };
  'game.persistenceError': { operation: 'load' | 'save'; reason: string };
  'world.ready': { sceneReady: true };
  'world.effectRequested': { kind: 'boost' | 'delivery' | 'confetti' | 'dust' | 'harvest'; at?: Vec3 };
  'goal.progress': { goalId: string; progress: number; target: number };
  'goal.completed': { goalId: string; label: string; rewardCredits: number; expansion: 'field' | 'silo' | 'yard' };
  'expansion.created': { kind: 'field' | 'silo' | 'yard'; id: string; stage: number };
  'expansion.siloFilled': { siloId: string; amount: number; fill: number; capacity: number };
  'mais.event': { fieldId: string; fieldName: string; bonusCredits: number; source: 'ready' | 'chat' };
  'core.error': { source: string; message: string };
  [type: string]: unknown;
}

export type EventListener<TPayload> = (
  payload: TPayload,
  event: DomainEvent<TPayload>
) => void;

type StoredListener = (payload: unknown, event: DomainEvent<unknown>) => void;

/** Small synchronous typed event bus. Listener errors never break the emitter. */
export class EventBus<TEvents extends Record<string, unknown> = GameEventMap> {
  private readonly listeners = new Map<string, Set<StoredListener>>();

  on<K extends keyof TEvents & string>(
    type: K,
    listener: EventListener<TEvents[K]>
  ): () => void {
    let bucket = this.listeners.get(type);
    if (!bucket) {
      bucket = new Set<StoredListener>();
      this.listeners.set(type, bucket);
    }
    bucket.add(listener as unknown as StoredListener);
    return () => this.off(type, listener);
  }

  once<K extends keyof TEvents & string>(
    type: K,
    listener: EventListener<TEvents[K]>
  ): () => void {
    const dispose = this.on(type, (payload, event) => {
      dispose();
      listener(payload, event);
    });
    return dispose;
  }

  off<K extends keyof TEvents & string>(
    type: K,
    listener: EventListener<TEvents[K]>
  ): void {
    const bucket = this.listeners.get(type);
    if (!bucket) return;
    bucket.delete(listener as unknown as StoredListener);
    if (bucket.size === 0) this.listeners.delete(type);
  }

  emit<K extends keyof TEvents & string>(type: K, payload: TEvents[K]): void {
    const bucket = this.listeners.get(type);
    if (!bucket) return;
    const event: DomainEvent<TEvents[K]> = { type, atMs: Date.now(), payload };
    for (const stored of [...bucket]) {
      try {
        (stored as unknown as EventListener<TEvents[K]>)(payload, event);
      } catch (error) {
        console.error(`[FarmTik] listener for "${type}" failed`, error);
      }
    }
  }

  listenerCount(type: string): number {
    return this.listeners.get(type)?.size ?? 0;
  }

  clear(type?: string): void {
    if (type === undefined) this.listeners.clear();
    else this.listeners.delete(type);
  }
}

export type GameEventBus = EventBus<GameEventMap>;
