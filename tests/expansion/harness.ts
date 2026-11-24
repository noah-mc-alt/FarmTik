/**
 * Referenz-Harness für die M1-Expansionsverträge.
 *
 * WICHTIG: Die echte Expansion/GoalManager-Implementierung liegt noch nicht in
 * src/. Dies ist ein testseitiger Vertragsdouble, der ausschließlich die
 * öffentlichen Typen aus src/types/index.ts nutzt. Die Tests prüfen damit die
 * Vertragssemantik, nicht eine konkrete Modulimplementierung. Sobald das echte
 * Modul geliefert ist, wird ausschließlich die Factory in diesem Harness auf
 * das Modul umgestellt; die Tests bleiben unverändert.
 */
import type {
  ExpansionSnapshot,
  ExpansionSystemApi,
  FieldExpansionPlan,
  FieldSnapshot,
  GameSnapshot,
  GoalDefinition,
  SiloState,
  TikTokInboundEvent,
} from '../../src/types';
import { isFieldSnapshot } from '../helpers/contracts';
import {
  isExpansionSnapshot,
  isFieldExpansionPlan,
  isSiloExpansionPlan,
} from '../helpers/expansion-contracts';

export interface ExpansionStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

class MemoryExpansionStorage implements ExpansionStorage {
  private readonly values = new Map<string, string>();
  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
  removeItem(key: string): void {
    this.values.delete(key);
  }
}

export function createExpansionStorage(): ExpansionStorage {
  return new MemoryExpansionStorage();
}

export interface RewardRecord {
  goalId: string;
  amount: number;
}

export interface ExpansionHarnessConfig {
  goals?: readonly GoalDefinition[];
  seed?: ExpansionSnapshot;
  storage?: ExpansionStorage | null;
  storageKey?: string;
  onReward?: (goal: GoalDefinition, amount: number) => void;
  now?: () => number;
}

export interface ExpansionHarness extends ExpansionSystemApi {
  /** Observability for the integration boundary that applies rewardCredits. */
  readonly rewards: readonly RewardRecord[];
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export function rectanglesOverlap(
  a: { x: number; z: number; width: number; depth: number },
  b: { x: number; z: number; width: number; depth: number }
): boolean {
  return (
    a.x < b.x + b.width && a.x + a.width > b.x && a.z < b.z + b.depth && a.z + a.depth > b.z
  );
}

/** Preferred corner first, then shift along X until a free slot is found. */
export function findFreeSlot(
  plan: FieldExpansionPlan,
  existing: readonly FieldSnapshot[],
  gap = 2
): { x: number; z: number; width: number; depth: number } {
  const width = Math.max(1, plan.width);
  const depth = Math.max(1, plan.depth);
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const candidate = {
      x: plan.anchor.x + attempt * (width + gap),
      z: plan.anchor.z,
      width,
      depth,
    };
    if (!existing.some((field) => rectanglesOverlap(candidate, field.bounds))) return candidate;
  }
  return { x: plan.anchor.x, z: plan.anchor.z, width, depth };
}

class ExpansionHarnessImpl implements ExpansionHarness {
  readonly rewards: RewardRecord[] = [];
  private state: ExpansionSnapshot;
  private readonly listeners = new Set<(snapshot: ExpansionSnapshot) => void>();
  private readonly goals: GoalDefinition[];
  private readonly storage: ExpansionStorage | null;
  private readonly storageKey: string;
  private readonly onReward?: (goal: GoalDefinition, amount: number) => void;
  private readonly now?: () => number;
  private clock = 0;
  private disposed = false;

  constructor(config: ExpansionHarnessConfig = {}) {
    this.goals = [...(config.goals ?? [])];
    this.storage = config.storage ?? null;
    this.storageKey = config.storageKey ?? 'farmtik.expansion.v1';
    this.onReward = config.onReward;
    this.now = config.now;

    const persisted = this.storage?.getItem(this.storageKey);
    if (persisted !== null && persisted !== undefined) {
      const parsed: unknown = JSON.parse(persisted);
      if (!isExpansionSnapshot(parsed)) throw new Error('ungültiger persistierter ExpansionSnapshot');
      this.state = clone(parsed);
    } else if (config.seed) {
      if (!isExpansionSnapshot(config.seed)) throw new Error('ungültiger ExpansionSnapshot-Seed');
      this.state = clone(config.seed);
    } else {
      this.state = {
        version: 1,
        stage: 0,
        goals: this.goals.map((goal) => ({
          id: goal.id,
          label: goal.label,
          progress: 0,
          target: goal.target,
          status: 'active',
        })),
        fields: [],
        silos: [],
        completedGoalIds: [],
      };
    }
  }

  private timestamp(): number {
    this.clock += 1;
    return this.now ? this.now() : 1_700_000_000_000 + this.clock * 1000;
  }

  private publish(next: ExpansionSnapshot): void {
    this.state = next;
    this.storage?.setItem(this.storageKey, JSON.stringify(next));
    for (const listener of [...this.listeners]) listener(this.getSnapshot());
  }

  private completeGoal(state: ExpansionSnapshot, goal: GoalDefinition): void {
    const progress = state.goals.find((entry) => entry.id === goal.id);
    if (progress) {
      progress.status = 'completed';
      progress.completedAtMs = this.timestamp();
    }
    state.completedGoalIds.push(goal.id);

    this.rewards.push({ goalId: goal.id, amount: goal.rewardCredits });
    this.onReward?.(goal, goal.rewardCredits);

    if (goal.expansion === 'field') {
      const plan: unknown = goal.plan;
      if (isFieldExpansionPlan(plan)) {
        state.fields.push({
          id: `expansion-field-${goal.id}`,
          name: plan.name,
          stage: 'idle',
          progress: 0,
          crop: plan.crop,
          bounds: findFreeSlot(plan, state.fields),
        });
      }
    } else if (goal.expansion === 'silo') {
      const plan: unknown = goal.plan;
      if (isSiloExpansionPlan(plan)) {
        const silo: SiloState = {
          id: `expansion-silo-${goal.id}`,
          name: plan.name,
          crop: plan.crop,
          capacity: plan.capacity,
          fill: 0,
          position: { ...plan.position },
        };
        state.silos.push(silo);
      }
    }
    state.stage = Math.max(state.stage, state.completedGoalIds.length);
  }

  getSnapshot(): ExpansionSnapshot {
    return clone(this.state);
  }

  applyViewerEvent(event: TikTokInboundEvent): void {
    if (this.disposed || !isTikTokEvent(event)) return;
    const next = clone(this.state);
    let changed = false;
    for (const goal of this.goals) {
      if (next.completedGoalIds.includes(goal.id)) continue;
      if (goal.source !== 'any' && goal.source !== event.kind) continue;
      const progress = next.goals.find((entry) => entry.id === goal.id);
      if (!progress || progress.status === 'completed') continue;
      progress.progress = Math.min(goal.target, progress.progress + 1);
      changed = true;
      if (progress.progress >= goal.target) this.completeGoal(next, goal);
    }
    if (changed) this.publish(next);
  }

  applyHarvest(field: FieldSnapshot, amount: number): void {
    if (this.disposed || !isFieldSnapshot(field) || !Number.isFinite(amount) || amount <= 0) return;
    const next = clone(this.state);
    let changed = false;

    for (const goal of this.goals) {
      if (goal.source !== 'harvest' || next.completedGoalIds.includes(goal.id)) continue;
      const progress = next.goals.find((entry) => entry.id === goal.id);
      if (!progress || progress.status === 'completed') continue;
      progress.progress = Math.min(goal.target, progress.progress + 1);
      changed = true;
      if (progress.progress >= goal.target) this.completeGoal(next, goal);
    }

    let remaining = amount;
    for (const silo of next.silos) {
      if (silo.crop !== field.crop || remaining <= 0) continue;
      const accepted = Math.min(remaining, Math.max(0, silo.capacity - silo.fill));
      if (accepted > 0) {
        silo.fill += accepted;
        remaining -= accepted;
        changed = true;
      }
    }
    if (changed) this.publish(next);
  }

  subscribe(listener: (snapshot: ExpansionSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  dispose(): void {
    this.disposed = true;
    this.listeners.clear();
  }
}

function isTikTokEvent(value: unknown): value is TikTokInboundEvent {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as TikTokInboundEvent).kind === 'string' &&
    typeof (value as TikTokInboundEvent).viewerId === 'string'
  );
}

export function createExpansionHarness(config: ExpansionHarnessConfig = {}): ExpansionHarness {
  return new ExpansionHarnessImpl(config);
}

/**
 * Test-Double für die erwartete Simulation.addField-Schnittstelle.
 * Die reale Simulation in src/gameplay besitzt diese Methode heute noch nicht.
 */
export interface WorkableSimulation {
  addField(field: FieldSnapshot): void;
  getSnapshot(): GameSnapshot;
}

export function createWorkableSimulation(): WorkableSimulation {
  const fields: FieldSnapshot[] = [];
  return {
    addField(field: FieldSnapshot): void {
      if (!isFieldSnapshot(field)) throw new Error('addField: ungültiger FieldSnapshot');
      fields.push(clone(field));
    },
    getSnapshot(): GameSnapshot {
      return {
        version: 1,
        simulatedAtMs: 0,
        fields: fields.map((field) => clone(field)),
        machines: [],
        credits: 0,
      };
    },
  };
}
