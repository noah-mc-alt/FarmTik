import type {
  CropKind,
  ExpansionSnapshot,
  ExpansionSystemApi,
  FieldExpansionPlan,
  FieldSnapshot,
  GoalDefinition,
  GoalProgress,
  SiloExpansionPlan,
  SiloState,
  TikTokInboundEvent,
  Vec3,
} from '../types';
import type { GameEventBus } from './events';
import type { StorageLike } from './persistence';

const STORAGE_KEY = 'farmtik.expansion.v1';
const INITIAL_STAGE = 1;

/** Options for one GoalManager + expansion system. All are optional. */
export interface ExpansionSystemOptions {
  goals?: readonly GoalDefinition[];
  /** Pass a StorageLike (or null to disable persistence). Defaults to localStorage when available. */
  storage?: StorageLike | null;
  key?: string;
  /** Injected clock for deterministic tests. Defaults to Date.now. */
  now?: () => number;
  /** Stage of the starting farm (stage 1 = Ausgangshof). */
  initialStage?: number;
}

/** Six configurable milestones. Add more GoalDefinitions to grow further. */
export const DEFAULT_EXPANSION_GOALS: GoalDefinition[] = [
  {
    id: 'goal-1',
    label: 'Erstes Feld',
    source: 'any',
    target: 10,
    rewardCredits: 100,
    expansion: 'field',
    plan: {
      name: 'Feld 5 · Weizen',
      crop: 'wheat',
      width: 60,
      depth: 50,
      anchor: { x: -66, y: 0, z: 142 },
    } satisfies FieldExpansionPlan,
  },
  {
    id: 'goal-2',
    label: 'Zweiter Bunkersilo',
    source: 'any',
    target: 25,
    rewardCredits: 150,
    expansion: 'silo',
    plan: {
      name: 'Bunkersilo 2',
      crop: 'wheat',
      capacity: 200,
      position: { x: 106, y: 0, z: -16 },
    } satisfies SiloExpansionPlan,
  },
  {
    id: 'goal-3',
    label: 'Weitere Felder',
    source: 'any',
    target: 50,
    rewardCredits: 200,
    expansion: 'field',
    plan: {
      name: 'Feld 6 · Mais',
      crop: 'corn',
      width: 60,
      depth: 50,
      anchor: { x: 2, y: 0, z: 142 },
    } satisfies FieldExpansionPlan,
  },
  {
    id: 'goal-4',
    label: 'Dritter Bunkersilo',
    source: 'any',
    target: 100,
    rewardCredits: 250,
    expansion: 'silo',
    plan: {
      name: 'Bunkersilo 3',
      crop: 'corn',
      capacity: 250,
      position: { x: 112, y: 0, z: -16 },
    } satisfies SiloExpansionPlan,
  },
  {
    id: 'goal-5',
    label: 'Hof erweitern',
    source: 'any',
    target: 200,
    rewardCredits: 300,
    expansion: 'yard',
  },
  {
    id: 'goal-6',
    label: 'Weiteres Feld',
    source: 'any',
    target: 400,
    rewardCredits: 400,
    expansion: 'field',
    plan: {
      name: 'Feld 7 · Gras',
      crop: 'grass',
      width: 60,
      depth: 50,
      anchor: { x: -66, y: 0, z: 206 },
    } satisfies FieldExpansionPlan,
  },
];

const GOAL_SOURCES = new Set(['chat', 'gift', 'follow', 'like', 'any', 'harvest']);
const EXPANSION_KINDS = new Set(['field', 'silo', 'yard']);
const CROPS = new Set(['wheat', 'corn', 'grass']);
const FIELD_STAGES = new Set(['idle', 'cultivated', 'seeded', 'growing', 'ready', 'harvested']);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const isVec3 = (value: unknown): boolean =>
  isRecord(value) && isFiniteNumber(value.x) && isFiniteNumber(value.y) && isFiniteNumber(value.z);

/** Runtime check for the versioned save contract. */
export function isValidExpansionSnapshot(value: unknown): value is ExpansionSnapshot {
  if (!isRecord(value) || value.version !== 1) return false;
  if (!isFiniteNumber(value.stage) || value.stage < 0) return false;
  if (!Array.isArray(value.goals) || !Array.isArray(value.fields)) return false;
  if (!Array.isArray(value.silos) || !Array.isArray(value.completedGoalIds)) return false;

  const goalsOk = value.goals.every((goal) =>
    isRecord(goal) &&
    typeof goal.id === 'string' && typeof goal.label === 'string' &&
    isFiniteNumber(goal.progress) && isFiniteNumber(goal.target) && goal.target >= 0 &&
    (goal.status === 'active' || goal.status === 'completed') &&
    (goal.completedAtMs === undefined || isFiniteNumber(goal.completedAtMs))
  );
  const fieldsOk = value.fields.every((field) =>
    isRecord(field) &&
    typeof field.id === 'string' && typeof field.name === 'string' &&
    typeof field.stage === 'string' && FIELD_STAGES.has(field.stage) &&
    isFiniteNumber(field.progress) &&
    typeof field.crop === 'string' && CROPS.has(field.crop) &&
    isRecord(field.bounds) &&
    isFiniteNumber(field.bounds.x) && isFiniteNumber(field.bounds.z) &&
    isFiniteNumber(field.bounds.width) && isFiniteNumber(field.bounds.depth)
  );
  const silosOk = value.silos.every((silo) =>
    isRecord(silo) &&
    typeof silo.id === 'string' && typeof silo.name === 'string' &&
    typeof silo.crop === 'string' && CROPS.has(silo.crop) &&
    isFiniteNumber(silo.capacity) && silo.capacity >= 0 &&
    isFiniteNumber(silo.fill) && silo.fill >= 0 && isVec3(silo.position)
  );

  return goalsOk && fieldsOk && silosOk &&
    value.completedGoalIds.every((id) => typeof id === 'string');
}

/** Validates a GoalDefinition list; invalid definitions are ignored, not executed. */
function validGoal(value: GoalDefinition): boolean {
  return !!value &&
    typeof value.id === 'string' && value.id.length > 0 &&
    typeof value.label === 'string' &&
    typeof value.source === 'string' && GOAL_SOURCES.has(value.source) &&
    isFiniteNumber(value.target) && value.target > 0 &&
    isFiniteNumber(value.rewardCredits) && value.rewardCredits >= 0 &&
    typeof value.expansion === 'string' && EXPANSION_KINDS.has(value.expansion);
}

function cloneSnapshot(snapshot: ExpansionSnapshot): ExpansionSnapshot {
  return {
    version: 1,
    stage: snapshot.stage,
    goals: snapshot.goals.map((goal) => ({ ...goal })),
    fields: snapshot.fields.map((field) => ({ ...field, bounds: { ...field.bounds } })),
    silos: snapshot.silos.map((silo) => ({ ...silo, position: { ...silo.position } })),
    completedGoalIds: [...snapshot.completedGoalIds],
  };
}

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    result.push(item);
  }
  return result;
}

/** Minimal-corner rect overlap with a small gap, so new fields never sit on old ones. */
function fieldsOverlap(a: FieldSnapshot['bounds'], b: FieldSnapshot['bounds']): boolean {
  const gap = 2;
  return !(
    a.x + a.width + gap <= b.x || b.x + b.width + gap <= a.x ||
    a.z + a.depth + gap <= b.z || b.z + b.depth + gap <= a.z
  );
}

function placeField(plan: FieldExpansionPlan, existing: FieldSnapshot[]): FieldSnapshot['bounds'] {
  const bounds: FieldSnapshot['bounds'] = {
    x: plan.anchor.x,
    z: plan.anchor.z,
    width: plan.width,
    depth: plan.depth,
  };
  if (!existing.some((field) => fieldsOverlap(bounds, field.bounds))) return bounds;

  // Spiral outward from the anchor in deterministic steps until a free slot is found.
  const step = Math.max(plan.width, plan.depth) + 4;
  for (let ring = 1; ring <= 12; ring += 1) {
    for (let dx = -ring; dx <= ring; dx += 1) {
      for (let dz = -ring; dz <= ring; dz += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
        const candidate = {
          x: bounds.x + dx * step,
          z: bounds.z + dz * step,
          width: bounds.width,
          depth: bounds.depth,
        };
        if (!existing.some((field) => fieldsOverlap(candidate, field.bounds))) return candidate;
      }
    }
  }
  // Deterministic fallback far from the anchor if the whole spiral is blocked.
  return { ...bounds, x: bounds.x + 13 * step, z: bounds.z + 13 * step };
}

function resolveStorage(): StorageLike | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * One GoalManager + expansion system. Viewer events and harvests are pushed in
 * by the composition root (no self-registered bus listeners); every completed
 * goal pays out once, creates exactly one expansion and persists immediately.
 */
export function createExpansionSystem(
  bus: GameEventBus,
  options: ExpansionSystemOptions = {}
): ExpansionSystemApi {
  const definitions = (options.goals ?? DEFAULT_EXPANSION_GOALS).filter(validGoal).map((goal) => ({ ...goal }));
  const storage = options.storage === undefined ? resolveStorage() : options.storage;
  const key = options.key ?? STORAGE_KEY;
  const now = options.now ?? (() => Date.now());
  const initialStage = options.initialStage ?? INITIAL_STAGE;
  const listeners = new Set<(snapshot: ExpansionSnapshot) => void>();
  let disposed = false;
  let migratedOnLoad = false;

  function load(): ExpansionSnapshot | null {
    if (!storage) return null;
    let raw: string | null = null;
    try {
      raw = storage.getItem(key);
    } catch (error) {
      bus.emit('game.persistenceError', { operation: 'load', reason: String(error) });
      return null;
    }
    if (raw === null) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (isValidExpansionSnapshot(parsed)) return parsed;
    } catch {
      // Corrupt save is treated like a missing one.
    }
    try {
      storage.removeItem(key);
    } catch {
      // A failed clear is non-fatal; the invalid save stays ignored on every load.
    }
    return null;
  }

  function initialSnapshot(): ExpansionSnapshot {
    const snapshot: ExpansionSnapshot = {
      version: 1,
      stage: initialStage,
      goals: definitions.map((goal) => ({
        id: goal.id,
        label: goal.label,
        progress: 0,
        target: goal.target,
        status: 'active',
        rewardCredits: goal.rewardCredits,
      })),
      fields: [],
      silos: [],
      completedGoalIds: [],
    };
    const saved = load();
    if (!saved) return snapshot;

    const savedGoals = new Map(saved.goals.map((goal) => [goal.id, goal]));
    const done = new Set(
      saved.completedGoalIds.filter((id) => definitions.some((goal) => goal.id === id))
    );
    for (const goal of snapshot.goals) {
      const previous = savedGoals.get(goal.id);
      if (!previous) continue;
      goal.progress = Math.max(0, Math.min(goal.target, Math.floor(previous.progress)));
      if (previous.status === 'completed' || done.has(goal.id)) {
        goal.status = 'completed';
        goal.progress = goal.target;
        goal.completedAtMs = previous.completedAtMs ?? now();
        done.add(goal.id);
      }
    }
    snapshot.completedGoalIds = [...done];
    // Saved geometry may come from an older plan (40x30 fields on today's
    // lanes, silos at retired positions). Goal plans own geometry; progress,
    // names, crops and fill levels are preserved.
    const fieldPlans = new Map<string, FieldExpansionPlan>(
      definitions
        .filter((goal) => goal.expansion === 'field' && goal.plan && 'anchor' in goal.plan)
        .map((goal) => [`field-${goal.id}`, goal.plan as FieldExpansionPlan] as const)
    );
    const siloPlans = new Map<string, SiloExpansionPlan>(
      definitions
        .filter((goal) => goal.expansion === 'silo' && goal.plan && 'position' in goal.plan)
        .map((goal) => [`silo-${goal.id}`, goal.plan as SiloExpansionPlan] as const)
    );
    snapshot.fields = dedupeById(saved.fields).map((field) => {
      const plan = fieldPlans.get(field.id);
      if (!plan) return field;
      const b = field.bounds;
      if (b.x !== plan.anchor.x || b.z !== plan.anchor.z
        || b.width !== plan.width || b.depth !== plan.depth) migratedOnLoad = true;
      return {
        ...field,
        bounds: { x: plan.anchor.x, z: plan.anchor.z, width: plan.width, depth: plan.depth },
      };
    });
    snapshot.silos = dedupeById(saved.silos).map((silo) => {
      const plan = siloPlans.get(silo.id);
      if (plan && (silo.position.x !== plan.position.x || silo.position.z !== plan.position.z)) {
        migratedOnLoad = true;
      }
      return {
        ...silo,
        position: plan ? { ...plan.position } : { ...silo.position },
        fill: Math.max(0, Math.min(silo.fill, silo.capacity)),
      };
    });
    if (isFiniteNumber(saved.stage) && saved.stage >= initialStage) snapshot.stage = saved.stage;
    return snapshot;
  }

  let snapshot = initialSnapshot();
  if (migratedOnLoad) persist();

  function persist(): void {
    if (!storage) return;
    try {
      storage.setItem(key, JSON.stringify(snapshot));
    } catch (error) {
      bus.emit('game.persistenceError', { operation: 'save', reason: String(error) });
    }
  }

  function commit(): void {
    persist();
    for (const listener of [...listeners]) {
      try {
        listener(snapshot);
      } catch (error) {
        bus.emit('core.error', { source: 'expansionListener', message: String(error) });
      }
    }
  }

  type Effect = () => void;

  /** Creates the single declared expansion. Returns its id, or null on bad config/duplicate. */
  function createExpansion(
    draft: ExpansionSnapshot,
    goal: GoalDefinition,
    effects: Effect[]
  ): string | null {
    const createdStage = draft.stage;
    if (goal.expansion === 'field') {
      const plan = goal.plan as FieldExpansionPlan | undefined;
      if (!plan || !isFiniteNumber(plan.width) || !isFiniteNumber(plan.depth) || !isVec3(plan.anchor)) {
        return null;
      }
      const id = `field-${goal.id}`;
      if (draft.fields.some((field) => field.id === id)) return null;
      draft.fields.push({
        id,
        name: String(plan.name ?? goal.label),
        stage: 'idle',
        progress: 0,
        crop: (CROPS.has(String(plan.crop)) ? plan.crop : 'wheat') as CropKind,
        bounds: placeField(plan, draft.fields),
      });
      effects.push(() => bus.emit('expansion.created', { kind: 'field', id, stage: createdStage }));
      return id;
    }
    if (goal.expansion === 'silo') {
      const plan = goal.plan as SiloExpansionPlan | undefined;
      if (!plan || !isFiniteNumber(plan.capacity) || !isVec3(plan.position)) return null;
      const id = `silo-${goal.id}`;
      if (draft.silos.some((silo) => silo.id === id)) return null;
      draft.silos.push({
        id,
        name: String(plan.name ?? goal.label),
        crop: (CROPS.has(String(plan.crop)) ? plan.crop : 'wheat') as CropKind,
        capacity: Math.max(0, plan.capacity),
        fill: 0,
        position: { ...plan.position },
      });
      effects.push(() => bus.emit('expansion.created', { kind: 'silo', id, stage: createdStage }));
      return id;
    }
    // Yard expansion has no geometry in the public snapshot; the event is the
    // hand-off for the world to enlarge the yard. Stable id prevents duplicates.
    const id = `yard-${goal.id}`;
    effects.push(() => bus.emit('expansion.created', { kind: 'yard', id, stage: createdStage }));
    return id;
  }

  /** Counts one step for every active goal whose source matches. */
  function advanceGoals(
    draft: ExpansionSnapshot,
    matches: (goal: GoalDefinition) => boolean,
    atMs: number,
    effects: Effect[]
  ): boolean {
    let changed = false;
    for (const definition of definitions) {
      if (draft.completedGoalIds.includes(definition.id)) continue;
      if (!matches(definition)) continue;
      const progress = draft.goals.find((goal) => goal.id === definition.id);
      if (!progress || progress.status === 'completed') continue;

      progress.progress = Math.min(progress.target, progress.progress + 1);
      effects.push(() => bus.emit('goal.progress', {
        goalId: progress.id,
        progress: progress.progress,
        target: progress.target,
      }));
      changed = true;

      if (progress.progress < progress.target) continue;
      progress.status = 'completed';
      progress.completedAtMs = atMs;
      draft.completedGoalIds.push(definition.id);
      draft.stage += 1;
      effects.push(() => bus.emit('goal.completed', {
        goalId: definition.id,
        label: definition.label,
        rewardCredits: definition.rewardCredits,
        expansion: definition.expansion,
      }));
      createExpansion(draft, definition, effects);
    }
    return changed;
  }

  function applyViewerEvent(event: TikTokInboundEvent): void {
    if (disposed || !event || typeof event.kind !== 'string' || typeof event.viewerId !== 'string') return;
    const atMs = now();
    const draft = cloneSnapshot(snapshot);
    const effects: Effect[] = [];
    const changed = advanceGoals(
      draft,
      (goal) => goal.source === 'any' || goal.source === event.kind,
      atMs,
      effects
    );
    if (!changed) return;
    snapshot = draft;
    for (const effect of effects) effect();
    commit();
  }

  function applyHarvest(field: FieldSnapshot, amount: number): void {
    if (disposed || !field || !isFiniteNumber(amount) || amount <= 0) return;
    const atMs = now();
    const draft = cloneSnapshot(snapshot);
    const effects: Effect[] = [];
    let changed = advanceGoals(draft, (goal) => goal.source === 'harvest', atMs, effects);

    // First-fit distribution across silos of the harvested crop, capped by capacity.
    let remaining = amount;
    for (const silo of draft.silos) {
      if (remaining <= 0) break;
      if (silo.crop !== field.crop) continue;
      const accepted = Math.min(remaining, Math.max(0, silo.capacity - silo.fill));
      if (accepted <= 0) continue;
      silo.fill += accepted;
      remaining -= accepted;
      const siloId = silo.id;
      const fill = silo.fill;
      const capacity = silo.capacity;
      effects.push(() => bus.emit('expansion.siloFilled', {
        siloId,
        amount: accepted,
        fill,
        capacity,
      }));
      changed = true;
    }
    if (!changed) return;
    snapshot = draft;
    for (const effect of effects) effect();
    commit();
  }

  return {
    getSnapshot: () => snapshot,
    applyViewerEvent,
    applyHarvest,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    dispose() {
      disposed = true;
      listeners.clear();
    },
  };
}
