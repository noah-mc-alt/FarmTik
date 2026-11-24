import { describe, expect, it, vi } from 'vitest';
import type { CropKind, FieldSnapshot, GoalDefinition, SiloExpansionPlan, TikTokInboundEvent } from '../types';
import { EventBus } from './events';
import {
  createExpansionSystem,
  DEFAULT_EXPANSION_GOALS,
  isValidExpansionSnapshot,
} from './expansion';
import type { StorageLike } from './persistence';

class MemoryStorage implements StorageLike {
  private readonly values = new Map<string, string>();
  getItem(key: string): string | null { return this.values.get(key) ?? null; }
  setItem(key: string, value: string): void { this.values.set(key, value); }
  removeItem(key: string): void { this.values.delete(key); }
}

const viewer = (kind: TikTokInboundEvent['kind'] = 'chat', viewerId = 'v1'): TikTokInboundEvent => ({
  kind,
  viewerId,
  displayName: viewerId,
});

const field = (crop: CropKind = 'wheat'): FieldSnapshot => ({
  id: 'f-test',
  name: 'Testfeld',
  stage: 'ready',
  progress: 1,
  crop,
  bounds: { x: 0, z: 0, width: 10, depth: 10 },
});

const goal = (over: Partial<GoalDefinition> = {}): GoalDefinition => ({
  id: 'g1',
  label: 'Testziel',
  source: 'any',
  target: 2,
  rewardCredits: 50,
  expansion: 'yard',
  ...over,
});

describe('expansion contracts', () => {
  it('ships six configurable milestones with real expansion plans', () => {
    expect(DEFAULT_EXPANSION_GOALS.map((g) => g.id)).toEqual([
      'goal-1', 'goal-2', 'goal-3', 'goal-4', 'goal-5', 'goal-6',
    ]);
    expect(DEFAULT_EXPANSION_GOALS.map((g) => g.target)).toEqual([10, 25, 50, 100, 200, 400]);
    expect(DEFAULT_EXPANSION_GOALS.map((g) => g.expansion)).toEqual([
      'field', 'silo', 'field', 'silo', 'yard', 'field',
    ]);
    expect(DEFAULT_EXPANSION_GOALS[0].plan).toEqual({
      name: 'Feld 5 · Weizen', crop: 'wheat', width: 60, depth: 50,
      anchor: { x: -66, y: 0, z: 142 },
    });
    expect(DEFAULT_EXPANSION_GOALS[2].plan).toEqual({
      name: 'Feld 6 · Mais', crop: 'corn', width: 60, depth: 50,
      anchor: { x: 2, y: 0, z: 142 },
    });
    expect(DEFAULT_EXPANSION_GOALS[5].plan).toEqual({
      name: 'Feld 7 · Gras', crop: 'grass', width: 60, depth: 50,
      anchor: { x: -66, y: 0, z: 206 },
    });
    expect(DEFAULT_EXPANSION_GOALS[1].plan).toEqual({
      name: 'Bunkersilo 2', crop: 'wheat', capacity: 200,
      position: { x: 106, y: 0, z: -16 },
    });
    expect(DEFAULT_EXPANSION_GOALS[3].plan).toEqual({
      name: 'Bunkersilo 3', crop: 'corn', capacity: 250,
      position: { x: 112, y: 0, z: -16 },
    });
  });

  it('validates the versioned save shape', () => {
    expect(isValidExpansionSnapshot(null)).toBe(false);
    expect(isValidExpansionSnapshot({ version: 2 })).toBe(false);
    expect(isValidExpansionSnapshot({
      version: 1, stage: 1, goals: [], fields: [], silos: [], completedGoalIds: [],
    })).toBe(true);
    expect(isValidExpansionSnapshot({
      version: 1, stage: 1, goals: [], fields: [], silos: [{ id: 's' }], completedGoalIds: [],
    })).toBe(false);
  });
});

describe('expansion silo placement', () => {
  // Geometrie der neuen Lagerzone (siehe Hof-Aufteilung): Bunkersilo und Windmühle.
  const BUNKER = { minX: 84, maxX: 100, minZ: -20.5, maxZ: -11.5 };
  const WINDMILL = { x: 104, z: -28, radius: 6 };

  const inBunker = (p: { x: number; z: number }): boolean =>
    p.x >= BUNKER.minX && p.x <= BUNKER.maxX && p.z >= BUNKER.minZ && p.z <= BUNKER.maxZ;
  const inWindmill = (p: { x: number; z: number }): boolean =>
    Math.hypot(p.x - WINDMILL.x, p.z - WINDMILL.z) <= WINDMILL.radius;

  const siloPlans = DEFAULT_EXPANSION_GOALS
    .filter((g) => g.expansion === 'silo')
    .map((g) => g.plan as SiloExpansionPlan);

  it('places both silos outside the bunker silo rectangle and the windmill', () => {
    expect(siloPlans).toHaveLength(2);
    for (const plan of siloPlans) {
      expect(inBunker(plan.position)).toBe(false);
      expect(inWindmill(plan.position)).toBe(false);
    }
  });

  it('keeps both silo positions unique after a restore', () => {
    const storage = new MemoryStorage();
    const bus = new EventBus();
    const first = createExpansionSystem(bus, { storage, goals: DEFAULT_EXPANSION_GOALS });
    const total = DEFAULT_EXPANSION_GOALS.reduce((sum, g) => sum + g.target, 0);
    for (let i = 0; i < total; i += 1) first.applyViewerEvent(viewer('chat', `v${i}`));

    const expectedIds = ['silo-goal-2', 'silo-goal-4'];
    expect(first.getSnapshot().silos.map((s) => s.id)).toEqual(expectedIds);
    first.dispose();

    const restored = createExpansionSystem(bus, { storage, goals: DEFAULT_EXPANSION_GOALS });
    expect(restored.getSnapshot().silos.map((s) => s.id)).toEqual(expectedIds);
    for (let i = 0; i < 20; i += 1) restored.applyViewerEvent(viewer('gift', `after-${i}`));

    const silos = restored.getSnapshot().silos;
    expect(silos).toHaveLength(2);
    expect(new Set(silos.map((s) => s.id)).size).toBe(2);
    expect(new Set(silos.map((s) => `${s.position.x},${s.position.z}`)).size).toBe(2);
    restored.dispose();
  });
});

describe('goal completion and payouts', () => {
  it('pays a goal exactly once, creates one field and raises the stage', () => {
    const bus = new EventBus();
    const completed = vi.fn();
    const created = vi.fn();
    bus.on('goal.completed', completed);
    bus.on('expansion.created', created);
    const system = createExpansionSystem(bus, {
      storage: null,
      goals: [goal({
        target: 2,
        expansion: 'field',
        plan: { name: 'Neues Feld', crop: 'corn', width: 60, depth: 50, anchor: { x: 2, y: 0, z: 142 } },
      })],
      now: () => 1234,
    });

    system.applyViewerEvent(viewer('chat', 'a'));
    expect(system.getSnapshot().goals[0].progress).toBe(1);
    expect(completed).not.toHaveBeenCalled();

    system.applyViewerEvent(viewer('gift', 'b'));
    const after = system.getSnapshot();
    expect(after.goals[0]).toMatchObject({ progress: 2, status: 'completed', completedAtMs: 1234 });
    expect(after.completedGoalIds).toEqual(['g1']);
    expect(after.stage).toBe(2);
    expect(after.fields).toHaveLength(1);
    expect(after.fields[0]).toMatchObject({
      id: 'field-g1', name: 'Neues Feld', crop: 'corn', stage: 'idle', progress: 0,
      bounds: { x: 2, z: 142, width: 60, depth: 50 },
    });
    expect(completed).toHaveBeenCalledTimes(1);
    expect(completed.mock.calls[0][0]).toMatchObject({ goalId: 'g1', rewardCredits: 50, expansion: 'field' });
    expect(created).toHaveBeenCalledTimes(1);
    expect(created.mock.calls[0][0]).toEqual({ kind: 'field', id: 'field-g1', stage: 2 });

    for (let i = 0; i < 10; i += 1) system.applyViewerEvent(viewer('chat', `late-${i}`));
    expect(system.getSnapshot().stage).toBe(2);
    expect(system.getSnapshot().fields).toHaveLength(1);
    expect(completed).toHaveBeenCalledTimes(1);
    expect(created).toHaveBeenCalledTimes(1);
    system.dispose();
  });

  it('counts only matching event sources', () => {
    const bus = new EventBus();
    const system = createExpansionSystem(bus, {
      storage: null,
      goals: [
        goal({ id: 'gift', source: 'gift', target: 1, expansion: 'yard' }),
        goal({ id: 'like', source: 'like', target: 1, expansion: 'yard' }),
      ],
    });
    system.applyViewerEvent(viewer('chat'));
    expect(system.getSnapshot().goals.map((g) => g.progress)).toEqual([0, 0]);
    system.applyViewerEvent(viewer('gift'));
    expect(system.getSnapshot().goals.map((g) => g.status)).toEqual(['completed', 'active']);
    system.applyViewerEvent(viewer('like'));
    expect(system.getSnapshot().goals.map((g) => g.status)).toEqual(['completed', 'completed']);
    expect(system.getSnapshot().completedGoalIds).toEqual(['gift', 'like']);
    system.dispose();
  });

  it('notifies subscribers and stops after dispose', () => {
    const bus = new EventBus();
    const system = createExpansionSystem(bus, { storage: null, goals: [goal({ target: 1 })] });
    const listener = vi.fn();
    const unsubscribe = system.subscribe(listener);
    system.applyViewerEvent(viewer());
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    system.applyViewerEvent(viewer());
    expect(listener).toHaveBeenCalledTimes(1);
    system.dispose();
    const snapshot = system.getSnapshot();
    system.applyViewerEvent(viewer());
    expect(system.getSnapshot()).toBe(snapshot);
  });
});

describe('persistence', () => {
  it('restores goals, fields and silos without duplicating them after restart', () => {
    const storage = new MemoryStorage();
    const bus = new EventBus();
    const created = vi.fn();
    bus.on('expansion.created', created);
    const goals = [
      goal({ id: 'gf', target: 2, expansion: 'field', plan: { name: 'F5', crop: 'wheat', width: 60, depth: 50, anchor: { x: -66, y: 0, z: 142 } } }),
      goal({ id: 'gs', target: 2, expansion: 'silo', plan: { name: 'S2', crop: 'wheat', capacity: 200, position: { x: -30, y: 0, z: -14 } } }),
    ];
    const first = createExpansionSystem(bus, { storage, goals });
    for (let i = 0; i < 3; i += 1) {
      first.applyViewerEvent(viewer('chat', `v${i}`));
    }
    expect(first.getSnapshot().completedGoalIds).toEqual(['gf', 'gs']);
    expect(first.getSnapshot().stage).toBe(3);
    expect(first.getSnapshot().fields).toHaveLength(1);
    expect(first.getSnapshot().silos).toHaveLength(1);
    first.dispose();

    const raw = JSON.parse(storage.getItem('farmtik.expansion.v1') ?? '{}');
    expect(raw.version).toBe(1);
    expect(isValidExpansionSnapshot(raw)).toBe(true);

    created.mockClear();
    const restored = createExpansionSystem(bus, { storage, goals });
    expect(restored.getSnapshot().stage).toBe(3);
    expect(restored.getSnapshot().completedGoalIds).toEqual(['gf', 'gs']);
    expect(restored.getSnapshot().fields).toHaveLength(1);
    expect(restored.getSnapshot().silos).toHaveLength(1);
    for (let i = 0; i < 5; i += 1) restored.applyViewerEvent(viewer('gift', `after-${i}`));
    expect(created).not.toHaveBeenCalled();
    expect(restored.getSnapshot().fields).toHaveLength(1);
    expect(restored.getSnapshot().silos).toHaveLength(1);
    expect(restored.getSnapshot().stage).toBe(3);
    restored.dispose();
  });

  it('ignores and clears corrupt saves', () => {
    const storage = new MemoryStorage();
    storage.setItem('farmtik.expansion.v1', '{"version":99,"stage":9}');
    const system = createExpansionSystem(new EventBus(), { storage, goals: [goal()] });
    expect(system.getSnapshot().stage).toBe(1);
    expect(system.getSnapshot().completedGoalIds).toEqual([]);
    expect(storage.getItem('farmtik.expansion.v1')).toBeNull();
    system.dispose();
  });

  it('migriert alte Feld- und Silogeometrie beim Laden und speichert sie sofort', () => {
    const storage = new MemoryStorage();
    storage.setItem('farmtik.expansion.v1', JSON.stringify({
      version: 1,
      stage: 3,
      goals: [],
      fields: [{
        id: 'field-goal-1', name: 'Feld 5 · Weizen', stage: 'idle', progress: 0,
        crop: 'wheat', bounds: { x: 6, z: 94, width: 40, depth: 30 },
      }],
      silos: [{
        id: 'silo-goal-2', name: 'Bunkersilo 2', crop: 'wheat', capacity: 200,
        fill: 0, position: { x: -30, y: 0, z: -14 },
      }],
      completedGoalIds: ['goal-1', 'goal-2'],
    }));
    const system = createExpansionSystem(new EventBus(), { storage });
    const restored = system.getSnapshot();
    expect(restored.fields[0]?.bounds).toEqual({ x: -66, z: 142, width: 60, depth: 50 });
    expect(restored.silos[0]?.position).toEqual({ x: 106, y: 0, z: -16 });
    const saved = JSON.parse(storage.getItem('farmtik.expansion.v1') ?? '{}');
    expect(saved.fields[0].bounds).toEqual(restored.fields[0]?.bounds);
    expect(saved.silos[0].position).toEqual(restored.silos[0]?.position);
    system.dispose();
  });

  it('places a new field in a free slot near its anchor', () => {
    const storage = new MemoryStorage();
    storage.setItem('farmtik.expansion.v1', JSON.stringify({
      version: 1,
      stage: 1,
      goals: [],
      fields: [field('wheat')],
      silos: [],
      completedGoalIds: [],
    }));
    const system = createExpansionSystem(new EventBus(), {
      storage,
      goals: [goal({ target: 1, expansion: 'field', plan: { name: 'F6', crop: 'corn', width: 60, depth: 50, anchor: { x: 0, y: 0, z: 0 } } })],
    });
    system.applyViewerEvent(viewer());
    const fields = system.getSnapshot().fields;
    expect(fields).toHaveLength(2);
    const placed = fields.find((f) => f.id === 'field-g1');
    expect(placed).toBeDefined();
    const b = placed!.bounds;
    const old = fields.find((f) => f.id === 'f-test')!.bounds;
    const overlaps = !(
      b.x + b.width <= old.x || old.x + old.width <= b.x ||
      b.z + b.depth <= old.z || old.z + old.depth <= b.z
    );
    expect(overlaps).toBe(false);
    system.dispose();
  });
});

describe('field layout v2 (60x50)', () => {
  const FIELD_AREA = { minX: -72, maxX: 68, minZ: 10, maxZ: 262 };
  const BASE_FIELDS: FieldSnapshot[] = [
    { x: -66, z: 14 }, { x: 2, z: 14 }, { x: -66, z: 78 }, { x: 2, z: 78 },
  ].map((corner, index) => ({
    id: `base-${index}`,
    name: `Basis ${index + 1}`,
    stage: 'idle',
    progress: 0,
    crop: 'wheat' as CropKind,
    bounds: { x: corner.x, z: corner.z, width: 60, depth: 50 },
  }));

  const overlaps = (a: FieldSnapshot['bounds'], b: FieldSnapshot['bounds']): boolean =>
    !(
      a.x + a.width <= b.x || b.x + b.width <= a.x ||
      a.z + a.depth <= b.z || b.z + b.depth <= a.z
    );

  it('aligns every expansion field to 60x50 without overlap and inside the field area', () => {
    const storage = new MemoryStorage();
    storage.setItem('farmtik.expansion.v1', JSON.stringify({
      version: 1,
      stage: 1,
      goals: [],
      fields: BASE_FIELDS,
      silos: [],
      completedGoalIds: [],
    }));
    const system = createExpansionSystem(new EventBus(), { storage });
    for (let i = 0; i < 400; i += 1) system.applyViewerEvent(viewer('chat', `v${i}`));

    const expansionFields = system.getSnapshot().fields.filter((field) => field.id.startsWith('field-goal-'));
    expect(expansionFields.map((field) => field.id)).toEqual([
      'field-goal-1', 'field-goal-3', 'field-goal-6',
    ]);
    for (const field of expansionFields) {
      expect(field.bounds.width).toBe(60);
      expect(field.bounds.depth).toBe(50);
      expect(field.bounds.x).toBeGreaterThanOrEqual(FIELD_AREA.minX);
      expect(field.bounds.x + field.bounds.width).toBeLessThanOrEqual(FIELD_AREA.maxX);
      expect(field.bounds.z).toBeGreaterThanOrEqual(FIELD_AREA.minZ);
      expect(field.bounds.z + field.bounds.depth).toBeLessThanOrEqual(FIELD_AREA.maxZ);
      for (const base of BASE_FIELDS) expect(overlaps(field.bounds, base.bounds)).toBe(false);
    }
    for (let i = 0; i < expansionFields.length; i += 1) {
      for (let j = i + 1; j < expansionFields.length; j += 1) {
        expect(overlaps(expansionFields[i]!.bounds, expansionFields[j]!.bounds)).toBe(false);
      }
    }
    system.dispose();
  });

  it('does not duplicate fields after create, restore and more events', () => {
    const storage = new MemoryStorage();
    const system = createExpansionSystem(new EventBus(), { storage });
    for (let i = 0; i < 400; i += 1) system.applyViewerEvent(viewer('chat', `v${i}`));
    const first = system.getSnapshot();
    expect(first.fields).toHaveLength(3);
    expect(new Set(first.fields.map((field) => field.id)).size).toBe(3);
    system.dispose();

    const bus = new EventBus();
    const created = vi.fn();
    bus.on('expansion.created', created);
    const restored = createExpansionSystem(bus, { storage });
    expect(restored.getSnapshot().fields).toEqual(first.fields);
    for (let i = 0; i < 25; i += 1) restored.applyViewerEvent(viewer('gift', `after-${i}`));
    const after = restored.getSnapshot();
    expect(after.fields.map((field) => field.id)).toEqual(first.fields.map((field) => field.id));
    expect(new Set(after.fields.map((field) => field.id)).size).toBe(3);
    expect(created).not.toHaveBeenCalled();
    restored.dispose();
  });
});

describe('silos', () => {
  it('fills matching silos up to capacity and emits one event per accepted amount', () => {
    const bus = new EventBus();
    const filled = vi.fn();
    bus.on('expansion.siloFilled', filled);
    const system = createExpansionSystem(bus, {
      storage: null,
      goals: [goal({ id: 'gs', target: 1, expansion: 'silo', plan: { name: 'S2', crop: 'wheat', capacity: 5, position: { x: -30, y: 0, z: -14 } } })],
    });
    system.applyViewerEvent(viewer());
    expect(system.getSnapshot().silos[0]).toMatchObject({
      id: 'silo-gs', crop: 'wheat', capacity: 5, fill: 0,
    });

    system.applyHarvest(field('wheat'), 3);
    expect(filled).toHaveBeenCalledTimes(1);
    expect(filled.mock.calls[0][0]).toEqual({ siloId: 'silo-gs', amount: 3, fill: 3, capacity: 5 });
    expect(system.getSnapshot().silos[0].fill).toBe(3);

    system.applyHarvest(field('corn'), 10);
    expect(filled).toHaveBeenCalledTimes(1);
    expect(system.getSnapshot().silos[0].fill).toBe(3);

    system.applyHarvest(field('wheat'), 4);
    expect(filled).toHaveBeenCalledTimes(2);
    expect(filled.mock.calls[1][0]).toEqual({ siloId: 'silo-gs', amount: 2, fill: 5, capacity: 5 });
    expect(system.getSnapshot().silos[0].fill).toBe(5);

    system.applyHarvest(field('wheat'), 1);
    expect(filled).toHaveBeenCalledTimes(2);
    system.applyHarvest(field('wheat'), Number.NaN);
    expect(filled).toHaveBeenCalledTimes(2);
    system.dispose();
  });

  it('advances harvest-source goals on harvest and creates one yard expansion', () => {
    const bus = new EventBus();
    const created = vi.fn();
    bus.on('expansion.created', created);
    const system = createExpansionSystem(bus, {
      storage: null,
      goals: [goal({ id: 'gh', source: 'harvest', target: 2, expansion: 'yard' })],
    });
    system.applyHarvest(field('wheat'), 1);
    expect(system.getSnapshot().goals[0].progress).toBe(1);
    system.applyHarvest(field('wheat'), 1);
    expect(system.getSnapshot().goals[0].status).toBe('completed');
    expect(created).toHaveBeenCalledTimes(1);
    expect(created.mock.calls[0][0]).toEqual({ kind: 'yard', id: 'yard-gh', stage: 2 });
    system.dispose();
  });
});
