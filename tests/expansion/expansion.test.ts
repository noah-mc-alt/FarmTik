import { describe, expect, it, vi } from 'vitest';
import { createSimulation } from '../../src/gameplay';
import { isGameSnapshot, makeFieldSnapshot } from '../helpers/contracts';
import {
  isExpansionSnapshot,
  makeFieldGoal,
  makeSiloGoal,
  makeViewerEvent,
} from '../helpers/expansion-contracts';
import {
  createExpansionHarness,
  createExpansionStorage,
  createWorkableSimulation,
  rectanglesOverlap,
} from './harness';

const chat = (viewerId: string) => makeViewerEvent({ kind: 'chat', viewerId });
const gift = (viewerId: string) => makeViewerEvent({ kind: 'gift', viewerId });

describe('M1 – TikTok-Ziel erzeugt genau ein Feld', () => {
  it('zahlt erst beim Erreichen des Ziels aus und legt genau ein Feld an', () => {
    const goal = makeFieldGoal({ id: 'goal-viewers', target: 3, rewardCredits: 50 });
    const onReward = vi.fn();
    const system = createExpansionHarness({ goals: [goal], onReward });

    system.applyViewerEvent(chat('v1'));
    system.applyViewerEvent(chat('v2'));
    expect(system.getSnapshot().fields).toHaveLength(0);
    expect(system.getSnapshot().goals[0]).toMatchObject({ progress: 2, status: 'active' });

    system.applyViewerEvent(chat('v3'));
    const snapshot = system.getSnapshot();
    expect(snapshot.fields).toHaveLength(1);
    expect(snapshot.fields[0]).toMatchObject({
      id: 'expansion-field-goal-viewers',
      name: goal.plan?.name,
      crop: 'wheat',
      stage: 'idle',
      progress: 0,
    });
    expect(snapshot.fields[0].bounds).toEqual({ x: 6, z: 14, width: 40, depth: 30 });
    expect(snapshot.completedGoalIds).toEqual(['goal-viewers']);
    expect(snapshot.goals[0].status).toBe('completed');
    expect(snapshot.goals[0].completedAtMs).toBeTypeOf('number');
    expect(onReward).toHaveBeenCalledTimes(1);
    expect(onReward).toHaveBeenCalledWith(goal, 50);
    expect(isExpansionSnapshot(snapshot)).toBe(true);
  });

  it('platziert weitere Felder kollisionsfrei in der richtigen Größe nahe dem Anker', () => {
    const first = makeFieldGoal({
      id: 'goal-a',
      source: 'chat',
      target: 1,
      plan: { name: 'A', crop: 'wheat', width: 40, depth: 30, anchor: { x: 6, y: 0, z: 14 } },
    });
    const second = makeFieldGoal({
      id: 'goal-b',
      source: 'follow',
      target: 1,
      plan: { name: 'B', crop: 'corn', width: 40, depth: 30, anchor: { x: 6, y: 0, z: 14 } },
    });
    const system = createExpansionHarness({ goals: [first, second] });

    system.applyViewerEvent(chat('v1'));
    system.applyViewerEvent(makeViewerEvent({ kind: 'follow', viewerId: 'v2' }));
    const [a, b] = system.getSnapshot().fields;

    expect(a.bounds).toEqual({ x: 6, z: 14, width: 40, depth: 30 });
    expect(b.bounds.width).toBe(40);
    expect(b.bounds.depth).toBe(30);
    expect(rectanglesOverlap(a.bounds, b.bounds)).toBe(false);
    expect(b.bounds.x).toBeGreaterThanOrEqual(a.bounds.x + a.bounds.width);
  });
});

describe('M1 – Feld ist bearbeitbar', () => {
  it('nimmt das expansions Feld über Simulation.addField an', () => {
    const goal = makeFieldGoal({ id: 'goal-workable', target: 1 });
    const system = createExpansionHarness({ goals: [goal] });
    system.applyViewerEvent(chat('v1'));
    const field = system.getSnapshot().fields[0];

    const simulation = createWorkableSimulation();
    simulation.addField(field);
    expect(isGameSnapshot(simulation.getSnapshot())).toBe(true);
    expect(simulation.getSnapshot().fields).toEqual([field]);
  });

  it('lässt die reale Simulation auf dem expansions Feld arbeiten', () => {
    const goal = makeFieldGoal({ id: 'goal-work-real', target: 1 });
    const system = createExpansionHarness({ goals: [goal] });
    system.applyViewerEvent(chat('v1'));
    const field = system.getSnapshot().fields[0];

    const simulation = createSimulation({
      fields: [field],
      machines: [{ id: 'tractor-1', kind: 'tractor', position: { x: 0, y: 0, z: 0 } }],
      jobDurationsMs: { cultivate: 100, seed: 100, harvest: 100 },
    });
    simulation.dispatch({
      type: 'machine.assign',
      machineId: 'tractor-1',
      fieldId: field.id,
      job: 'cultivate',
    });

    let stage = field.stage;
    for (let i = 0; i < 400 && stage !== 'cultivated'; i += 1) {
      stage = simulation.tick(50).snapshot.fields.find((entry) => entry.id === field.id)?.stage ?? stage;
    }
    expect(simulation.getSnapshot().fields.find((entry) => entry.id === field.id)?.stage).toBe(
      'cultivated'
    );
  });
});

describe('M1 – weiterer Meilenstein erzeugt Bunkersilo', () => {
  it('legt erst beim Geschenk-Ziel genau ein Silo an und filtert andere Eventarten', () => {
    const goal = makeSiloGoal({ id: 'goal-gifts', source: 'gift', target: 2, rewardCredits: 100 });
    const system = createExpansionHarness({ goals: [goal] });

    system.applyViewerEvent(chat('v1'));
    expect(system.getSnapshot().goals[0].progress).toBe(0);
    expect(system.getSnapshot().silos).toHaveLength(0);

    system.applyViewerEvent(gift('v2'));
    expect(system.getSnapshot().silos).toHaveLength(0);
    system.applyViewerEvent(gift('v3'));

    const snapshot = system.getSnapshot();
    expect(snapshot.silos).toHaveLength(1);
    expect(snapshot.silos[0]).toMatchObject({
      id: 'expansion-silo-goal-gifts',
      name: 'Bunkersilo',
      crop: 'wheat',
      capacity: 250,
      fill: 0,
    });
    expect(snapshot.silos[0].position).toEqual({ x: 100, y: 0, z: 100 });
    expect(snapshot.completedGoalIds).toEqual(['goal-gifts']);
    expect(isExpansionSnapshot(snapshot)).toBe(true);
  });
});

describe('M1 – Silo nimmt Erntegut bis capacity auf', () => {
  it('begrenzt den Füllstand auf die Kapazität und ignoriert fremde Früchte', () => {
    const goal = makeSiloGoal({ id: 'goal-silo-cap', target: 1 });
    const system = createExpansionHarness({ goals: [goal] });
    system.applyViewerEvent(gift('v1'));

    system.applyHarvest(makeFieldSnapshot({ crop: 'wheat' }), 120);
    expect(system.getSnapshot().silos[0].fill).toBe(120);

    system.applyHarvest(makeFieldSnapshot({ crop: 'wheat' }), 200);
    expect(system.getSnapshot().silos[0].fill).toBe(250);

    system.applyHarvest(makeFieldSnapshot({ crop: 'wheat' }), 50);
    system.applyHarvest(makeFieldSnapshot({ crop: 'corn' }), 50);
    expect(system.getSnapshot().silos[0].fill).toBe(250);
    expect(isExpansionSnapshot(system.getSnapshot())).toBe(true);
  });
});

describe('M1 – Neustart/Persistenz behält alle Erweiterungen ohne Duplikate', () => {
  it('stellt Felder, Silos und abgeschlossene Ziele wieder her', () => {
    const fieldGoal = makeFieldGoal({ id: 'goal-persist-field', source: 'chat', target: 2 });
    const siloGoal = makeSiloGoal({ id: 'goal-persist-silo', source: 'gift', target: 2 });
    const thirdGoal = makeFieldGoal({
      id: 'goal-persist-later',
      source: 'follow',
      target: 1,
      plan: { name: 'Nord-Weizen', crop: 'wheat', width: 40, depth: 30, anchor: { x: 106, y: 0, z: 14 } },
    });
    const storage = createExpansionStorage();

    const first = createExpansionHarness({ goals: [fieldGoal, siloGoal, thirdGoal], storage });
    first.applyViewerEvent(chat('a'));
    first.applyViewerEvent(chat('b'));
    first.applyViewerEvent(gift('c'));
    first.applyViewerEvent(gift('d'));
    const before = first.getSnapshot();
    expect(before.fields).toHaveLength(1);
    expect(before.silos).toHaveLength(1);
    first.dispose();

    const second = createExpansionHarness({ goals: [fieldGoal, siloGoal, thirdGoal], storage });
    expect(second.getSnapshot()).toEqual(before);
    expect(isExpansionSnapshot(JSON.parse(JSON.stringify(second.getSnapshot())))).toBe(true);

    second.applyViewerEvent(chat('duplicate'));
    second.applyViewerEvent(gift('duplicate'));
    expect(second.getSnapshot().fields).toHaveLength(1);
    expect(second.getSnapshot().silos).toHaveLength(1);

    second.applyViewerEvent(makeViewerEvent({ kind: 'follow', viewerId: 'new' }));
    expect(second.getSnapshot().fields).toHaveLength(2);
    expect(second.getSnapshot().silos).toHaveLength(1);
    const ids = second.getSnapshot().fields.map((field) => field.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('M1 – wiederholte Events zahlen nicht erneut aus', () => {
  it('behält genau eine Auszahlung und fasst den Fortschritt nach unten ab', () => {
    const goal = makeFieldGoal({ id: 'goal-once', target: 3, rewardCredits: 50 });
    const onReward = vi.fn();
    const system = createExpansionHarness({ goals: [goal], onReward });

    for (let i = 0; i < 12; i += 1) system.applyViewerEvent(chat(`v${i}`));

    expect(system.getSnapshot().fields).toHaveLength(1);
    expect(system.getSnapshot().goals[0].progress).toBe(3);
    expect(system.getSnapshot().completedGoalIds).toEqual(['goal-once']);
    expect(onReward).toHaveBeenCalledTimes(1);
    expect(system.rewards).toEqual([{ goalId: 'goal-once', amount: 50 }]);
  });
});
