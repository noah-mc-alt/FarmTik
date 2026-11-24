/**
 * Boss-owned integration test: the exact wiring used in registerModules.ts,
 * exercised against the real GoalManager, simulation and silo logic.
 */
import { describe, expect, it } from 'vitest';
import { EventBus } from '../../src/core/events';
import { createExpansionSystem } from '../../src/core/expansion';
import { createSimulation, DEFAULT_ECONOMY } from '../../src/gameplay';
import type { Simulation } from '../../src/gameplay';
import type { ExpansionSnapshot, TikTokInboundEvent } from '../../src/types';

const KEY = 'test.expansion.integration';

class MemoryStorage {
  private readonly values = new Map<string, string>();
  getItem(key: string): string | null {
    return this.values.has(key) ? this.values.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
  removeItem(key: string): void {
    this.values.delete(key);
  }
}

interface Wiring {
  bus: EventBus;
  expansion: ReturnType<typeof createExpansionSystem>;
  simulation: Simulation;
  storage: MemoryStorage;
  fills: Array<{ siloId: string; amount: number; fill: number; capacity: number }>;
  completed: Array<{ goalId: string; rewardCredits: number }>;
  step(): void;
}

function createWiring(): Wiring {
  const bus = new EventBus();
  const storage = new MemoryStorage();
  const expansion = createExpansionSystem(bus, { storage, key: KEY, now: () => 1000 });
  const fills: Wiring['fills'] = [];
  const completed: Wiring['completed'] = [];

  // Same wiring as registerModules: one GoalManager, one simulation, explicit
  // harvest handling, and no autonomous planning so only real commands run.
  const simulation = createSimulation({
    tickMs: 50,
    credits: 0,
    autoPlan: false,
    machine: { speedUnitsPerMs: 0.5, trafficRadius: 0 },
    fields: [{
      id: 'test-wheat',
      name: 'Test-Weizen',
      crop: 'wheat',
      bounds: { x: 0, z: 0, width: 8, depth: 8 },
      stage: 'ready',
    }],
  });

  bus.on('expansion.siloFilled', (payload) => fills.push({ ...payload }));
  bus.on('goal.completed', (payload) => {
    completed.push({ goalId: payload.goalId, rewardCredits: payload.rewardCredits });
    simulation.addCredits(payload.rewardCredits);
  });
  bus.on('viewer.eventReceived', (event) => expansion.applyViewerEvent(event));
  expansion.subscribe((snapshot: ExpansionSnapshot) => {
    const known = new Set(simulation.getSnapshot().fields.map((field) => field.id));
    for (const field of snapshot.fields) {
      if (known.has(field.id)) continue;
      simulation.addField({
        id: field.id,
        name: field.name,
        crop: field.crop,
        bounds: { ...field.bounds },
      });
      known.add(field.id);
    }
  });

  return {
    bus,
    expansion,
    simulation,
    storage,
    fills,
    completed,
    step() {
      const result = simulation.tick(50);
      for (const event of result.events) {
        if (event.type !== 'field.stageChanged') continue;
        const payload = event.payload as { fieldId: string; to: string };
        if (payload.to !== 'harvested') continue;
        const field = result.snapshot.fields.find((entry) => entry.id === payload.fieldId);
        if (field) expansion.applyHarvest(field, DEFAULT_ECONOMY.cropYield[field.crop]);
      }
    },
  };
}

function viewer(index: number): TikTokInboundEvent {
  return { kind: 'chat', viewerId: `v-${index}`, displayName: `Viewer ${index}` };
}

describe('expansion wiring (GoalManager → simulation → silo)', () => {
  it('completes two goals exactly once and pays both rewards', () => {
    const wiring = createWiring();
    for (let i = 0; i < 30; i += 1) wiring.bus.emit('viewer.eventReceived', viewer(i));

    expect(wiring.completed.map((entry) => entry.goalId)).toEqual(['goal-1', 'goal-2']);
    expect(wiring.completed.reduce((sum, entry) => sum + entry.rewardCredits, 0)).toBe(250);
    expect(wiring.expansion.getSnapshot().stage).toBe(3);

    // Repeating events must not pay completed goals again (active goal 3 may advance).
    for (let i = 0; i < 10; i += 1) wiring.bus.emit('viewer.eventReceived', viewer(i));
    expect(wiring.completed.map((entry) => entry.goalId)).toEqual(['goal-1', 'goal-2']);
    expect(wiring.completed).toHaveLength(2);
    expect(wiring.expansion.getSnapshot().fields).toHaveLength(1);
    expect(wiring.expansion.getSnapshot().silos).toHaveLength(1);
    const goal3 = wiring.expansion.getSnapshot().goals.find((goal) => goal.id === 'goal-3')!;
    expect(goal3.progress).toBe(40);
  });

  it('stores a real harvest in the silo and restores everything on restart', () => {
    const wiring = createWiring();
    for (let i = 0; i < 25; i += 1) wiring.bus.emit('viewer.eventReceived', viewer(i));

    // The same UI command path: assign a harvester to the ready wheat field.
    wiring.simulation.dispatch({
      type: 'machine.assign',
      machineId: 'harvester-1',
      fieldId: 'test-wheat',
      job: 'harvest',
    });
    const assigned = wiring.simulation.getSnapshot().machines.find((m) => m.id === 'harvester-1');
    expect(assigned?.assignedFieldId).toBe('test-wheat');

    let harvested = false;
    for (let tick = 0; tick < 200 && !harvested; tick += 1) {
      wiring.step();
      harvested = wiring.fills.length > 0;
    }
    expect(harvested).toBe(true);
    expect(wiring.fills).toEqual([{
      siloId: 'silo-goal-2',
      amount: DEFAULT_ECONOMY.cropYield.wheat,
      fill: DEFAULT_ECONOMY.cropYield.wheat,
      capacity: 200,
    }]);
    expect(wiring.expansion.getSnapshot().silos[0].fill).toBe(DEFAULT_ECONOMY.cropYield.wheat);

    // Restart: the same save key must restore without duplicating anything.
    const restored = createExpansionSystem(wiring.bus, { storage: wiring.storage, key: KEY });
    const snapshot = restored.getSnapshot();
    expect(snapshot.stage).toBe(3);
    expect(snapshot.fields.map((field) => field.id)).toEqual(['field-goal-1']);
    expect(snapshot.silos).toHaveLength(1);
    expect(snapshot.silos[0].fill).toBe(DEFAULT_ECONOMY.cropYield.wheat);
    expect(snapshot.completedGoalIds.sort()).toEqual(['goal-1', 'goal-2']);
    restored.dispose();
  });
});
