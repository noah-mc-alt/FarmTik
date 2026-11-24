import { describe, expect, it } from 'vitest';
import type { DomainEvent, Vec3 } from '../../types';
import type { FieldSeed } from '../types';
import { createSimulation, createDefaultFields, serpentinePath } from '../simulation';

type Sim = ReturnType<typeof createSimulation>;

/** Small, idle plots for tests that assume the original compact layout. */
function smallFields(): FieldSeed[] {
  return [
    { id: 'field-a', name: 'A', crop: 'wheat', bounds: { x: 6, z: -8, width: 12, depth: 10 } },
    { id: 'field-b', name: 'B', crop: 'corn', bounds: { x: 6, z: 10, width: 12, depth: 10 } },
    { id: 'field-c', name: 'C', crop: 'grass', bounds: { x: -18, z: 10, width: 12, depth: 10 } },
  ];
}

function run(sim: Sim, ticks: number): DomainEvent[] {
  const all: DomainEvent[] = [];
  for (let i = 0; i < ticks; i += 1) all.push(...sim.tick().events);
  return all;
}

function statusOf(events: DomainEvent[], machineId: string, status: string): boolean {
  return events.some(
    (event) =>
      event.type === 'machine.statusChanged' &&
      (event.payload as { machineId: string; status: string }).machineId === machineId &&
      (event.payload as { machineId: string; status: string }).status === status,
  );
}

describe('createSimulation', () => {
  it('returns a versioned snapshot and plans the first job on tick one', () => {
    const sim = createSimulation({ fields: smallFields() });
    const first = sim.tick();
    expect(first.snapshot.version).toBe(1);
    expect(first.snapshot.simulatedAtMs).toBe(50);
    expect(first.snapshot.fields).toHaveLength(3);
    expect(first.snapshot.machines).toHaveLength(5);
    expect(statusOf(first.events, 'tractor-1', 'routing')).toBe(true);
    const tractor = first.snapshot.machines.find((m) => m.id === 'tractor-1');
    expect(tractor?.activeJobId).toBe('job-1');
    expect(tractor?.assignedFieldId).toBe('field-a');
  });

  it('is deterministic for identical configurations', () => {
    const a = createSimulation();
    const b = createSimulation();
    for (let i = 0; i < 200; i += 1) {
      a.tick();
      b.tick();
    }
    expect(a.getSnapshot()).toEqual(b.getSnapshot());
  });

  it('drives a field through the complete work chain with contract events', () => {
    const sim = createSimulation({
      fieldTimings: {
        germinationMs: 200,
        growthMs: { wheat: 300, corn: 300, grass: 300 },
        resetMs: 200,
      },
      jobDurationsMs: { cultivate: 200, seed: 200, harvest: 200 },
      machine: { lowFuelThreshold: 1, speedUnitsPerMs: 0.2 },
    });
    const events = run(sim, 300);
    const transitions = events
      .filter(
        (event) =>
          event.type === 'field.stageChanged' &&
          (event.payload as { fieldId: string }).fieldId === 'field-a',
      )
      .map((event) => {
        const p = event.payload as { from: string; to: string };
        return `${p.from}->${p.to}`;
      });
    expect(transitions).toContain('idle->cultivated');
    expect(transitions).toContain('cultivated->seeded');
    expect(transitions).toContain('seeded->growing');
    expect(transitions).toContain('growing->ready');
    expect(transitions).toContain('ready->harvested');
    expect(transitions).toContain('harvested->idle');
    expect(events.every((e) => e.type === 'field.stageChanged' || e.type === 'machine.statusChanged')).toBe(true);
  });

  it('emits exactly the documented event payload shapes', () => {
    const sim = createSimulation({
      fieldTimings: { germinationMs: 100, growthMs: { wheat: 100, corn: 100, grass: 100 }, resetMs: 100 },
      jobDurationsMs: { cultivate: 100, seed: 100, harvest: 100 },
      machine: { speedUnitsPerMs: 0.2, lowFuelThreshold: 1 },
    });
    const events = run(sim, 120);
    const fieldEvent = events.find((e) => e.type === 'field.stageChanged');
    const machineEvent = events.find((e) => e.type === 'machine.statusChanged');
    expect(fieldEvent).toBeDefined();
    expect(machineEvent).toBeDefined();
    expect(Object.keys(fieldEvent!.payload as object).sort()).toEqual(['fieldId', 'from', 'to']);
    expect(Object.keys(machineEvent!.payload as object).sort()).toEqual(['machineId', 'status']);
    expect(events.every((e) => typeof e.atMs === 'number' && e.atMs >= 50)).toBe(true);
  });

  it('keeps producing harvests over a long run without stalling', () => {
    const sim = createSimulation({
      fieldTimings: {
        germinationMs: 200,
        growthMs: { wheat: 300, corn: 300, grass: 300 },
        resetMs: 200,
      },
      jobDurationsMs: { cultivate: 200, seed: 200, harvest: 200 },
      machine: { speedUnitsPerMs: 0.2, lowFuelThreshold: 5 },
    });
    const events = run(sim, 600);
    const harvests = events.filter(
      (event) =>
        event.type === 'field.stageChanged' &&
        (event.payload as { to: string }).to === 'harvested',
    );
    expect(harvests.length).toBeGreaterThanOrEqual(3);
    expect(sim.getSnapshot().credits).toBeGreaterThan(200);
    expect(sim.getSnapshot().fields.every((f) => Number.isFinite(f.progress))).toBe(true);
  });

  it('honours a manual assignment when autonomous planning is off', () => {
    const sim = createSimulation({ autoPlan: false, fields: smallFields() });
    sim.dispatch({ type: 'machine.assign', machineId: 'tractor-1', fieldId: 'field-a', job: 'cultivate' });
    const routed = sim.tick();
    expect(routed.snapshot.machines.find((m) => m.id === 'tractor-1')?.status).toBe('routing');
    const events = [...routed.events, ...run(sim, 90)];
    expect(statusOf(events, 'tractor-1', 'working')).toBe(true);
    expect(sim.getSnapshot().fields.find((f) => f.id === 'field-a')?.stage).toBe('cultivated');
    expect(sim.getSnapshot().credits).toBeGreaterThan(200);
  });

  it('consumes fuel, refuels at the station and charges credits', () => {
    const sim = createSimulation({
      autoPlan: false,
      credits: 100,
      machines: [{ id: 'low-fuel-tractor', kind: 'tractor', position: { x: 0, y: 0, z: 0 }, fuel: 10 }],
      jobDurationsMs: { cultivate: 100000, seed: 100000, harvest: 100000 },
    });
    sim.dispatch({ type: 'machine.assign', machineId: 'low-fuel-tractor', fieldId: 'field-a', job: 'cultivate' });
    const events = run(sim, 120);
    expect(statusOf(events, 'low-fuel-tractor', 'refueling')).toBe(true);
    expect(sim.getSnapshot().credits).toBeLessThan(100);
    expect(sim.getSnapshot().machines.every((m) => m.fuel >= 0 && m.fuel <= 100)).toBe(true);
  });

  it('resolves traffic into blocked and back into routing', () => {
    const sim = createSimulation({
      autoPlan: false,
      fields: smallFields(),
      machines: [
        { id: 'm-a', kind: 'tractor', position: { x: 0, y: 0, z: 0 } },
        { id: 'm-b', kind: 'seeder', position: { x: 1, y: 0, z: 0 } },
      ],
    });
    sim.dispatch({ type: 'machine.assign', machineId: 'm-a', fieldId: 'field-a', job: 'cultivate' });
    sim.dispatch({ type: 'machine.assign', machineId: 'm-b', fieldId: 'field-b', job: 'seed' });
    const early = run(sim, 3);
    expect(statusOf(early, 'm-b', 'blocked')).toBe(true);
    const later = run(sim, 20);
    expect(statusOf(later, 'm-b', 'routing')).toBe(true);
  });

  it('freezes time and events while paused', () => {
    const sim = createSimulation();
    sim.dispatch({ type: 'game.pause', paused: true });
    const before = sim.getSnapshot();
    const paused = sim.tick();
    expect(paused.snapshot).toEqual(before);
    expect(paused.events).toEqual([]);
    sim.dispatch({ type: 'game.pause', paused: false });
    expect(sim.tick().snapshot.simulatedAtMs).toBe(50);
  });

  it('deduplicates field ids from the initial config', () => {
    const sim = createSimulation({
      fields: [
        { id: 'dup', name: 'first', crop: 'wheat', bounds: { x: 0, z: 0, width: 4, depth: 4 } },
        { id: 'dup', name: 'second', crop: 'corn', bounds: { x: 9, z: 9, width: 4, depth: 4 } },
      ],
    });
    expect(sim.getSnapshot().fields).toHaveLength(1);
    expect(sim.getSnapshot().fields[0].name).toBe('first');
  });

  it('adds a field at runtime, plans it and drives it through the full chain', () => {
    const sim = createSimulation({
      fields: [smallFields()[0]],
      fieldTimings: {
        germinationMs: 100,
        growthMs: { wheat: 100, corn: 100, grass: 100 },
        resetMs: 100,
      },
      // no jobDurationsMs: the serpentine path duration stays in effect
      machine: { speedUnitsPerMs: 0.2, lowFuelThreshold: 1 },
    });

    const before = sim.getSnapshot();
    const seed: FieldSeed = {
      id: 'field-added',
      name: 'New West Wheat',
      crop: 'wheat',
      bounds: { x: -40, z: -20, width: 16, depth: 14 },
    };
    sim.addField(seed);
    const afterAdd = sim.getSnapshot();

    expect(afterAdd.fields).toHaveLength(before.fields.length + 1);
    expect(afterAdd.fields.find((f) => f.id === 'field-added')).toEqual({
      id: 'field-added',
      name: 'New West Wheat',
      stage: 'idle',
      progress: 0,
      crop: 'wheat',
      bounds: { x: -40, z: -20, width: 16, depth: 14 },
    });
    expect(afterAdd.fields.slice(0, before.fields.length)).toEqual(before.fields);
    expect(afterAdd.machines).toEqual(before.machines);
    expect(afterAdd.credits).toBe(before.credits);
    expect(afterAdd.simulatedAtMs).toBe(before.simulatedAtMs);

    // A second seed with the same id changes nothing, not even the payload.
    sim.addField({
      ...seed,
      name: 'Duplicate',
      crop: 'corn',
      bounds: { x: 999, z: 999, width: 1, depth: 1 },
    });
    expect(sim.getSnapshot().fields).toHaveLength(before.fields.length + 1);
    expect(sim.getSnapshot().fields.find((f) => f.id === 'field-added')?.name).toBe('New West Wheat');

    const events: DomainEvent[] = [];
    const workPositions: Vec3[] = [];
    let assigned = false;
    let worked = false;
    for (let i = 0; i < 200; i += 1) {
      const result = sim.tick();
      events.push(...result.events);
      for (const machine of result.snapshot.machines) {
        if (machine.assignedFieldId === 'field-added' && machine.activeJobId) assigned = true;
        if (machine.assignedFieldId === 'field-added' && machine.status === 'working') {
          worked = true;
          workPositions.push({ ...machine.position });
        }
      }
    }

    expect(assigned).toBe(true);
    expect(worked).toBe(true);
    // Serpentine path across several rows, not a single standing point.
    expect(new Set(workPositions.map((p) => Math.round(p.z))).size).toBeGreaterThan(2);
    expect(workPositions.every((p) => p.x >= -40 && p.x <= -24 && p.z >= -20 && p.z <= -6)).toBe(true);

    const transitions = events
      .filter(
        (event) =>
          event.type === 'field.stageChanged' &&
          (event.payload as { fieldId: string }).fieldId === 'field-added',
      )
      .map((event) => {
        const p = event.payload as { from: string; to: string };
        return `${p.from}->${p.to}`;
      });
    expect(transitions).toContain('idle->cultivated');
    expect(transitions).toContain('cultivated->seeded');
    expect(transitions).toContain('seeded->growing');
    expect(transitions).toContain('growing->ready');
    expect(transitions).toContain('ready->harvested');
    expect(sim.getSnapshot().fields.find((f) => f.id === 'field-added')).toBeDefined();
  });

  it('routes from the enlarged yard to field-a and drives serpentine sections', () => {
    const sim = createSimulation({
      tickMs: 50,
      fields: [
        { id: 'field-a', name: 'Nord-Weizen', crop: 'wheat', bounds: { x: 6, z: 14, width: 40, depth: 30 } },
      ],
      machines: [{ id: 'tractor-yard', kind: 'tractor', position: { x: 46, y: 0, z: -6 } }],
      autoPlan: false,
      machine: {
        // Boss' production speed stays untouched; fuel rates are lowered only
        // so this routing test is not interrupted by a refuelling detour.
        speedUnitsPerMs: 0.0075,
        lowFuelThreshold: 1,
        routeFuelPerMs: 0.0005,
        workFuelPerMs: 0.0005,
      },
    });
    sim.dispatch({ type: 'machine.assign', machineId: 'tractor-yard', fieldId: 'field-a', job: 'cultivate' });

    const events: DomainEvent[] = [];
    const workPositions: Vec3[] = [];
    let firstWorkingTick = -1;
    for (let tick = 1; tick <= 1400; tick += 1) {
      const result = sim.tick();
      events.push(...result.events);
      const machine = result.snapshot.machines[0];
      if (machine.status === 'working') {
        if (firstWorkingTick < 0) firstWorkingTick = tick;
        workPositions.push({ ...machine.position });
      }
    }

    // Finite approach from the new yard (x 46, z -6) to the 40x30 field at (6,14).
    expect(firstWorkingTick).toBeGreaterThan(0);
    expect(firstWorkingTick).toBeLessThan(400);
    expect(workPositions.length).toBeGreaterThan(50);
    expect(workPositions.every((p) => p.x >= 6 && p.x <= 46 && p.z >= 14 && p.z <= 44)).toBe(true);

    // The serpentine path advances through several rows, not one standing point.
    const rows = [...new Set(workPositions.map((p) => Math.round(p.z)))].sort((a, b) => a - b);
    expect(rows.length).toBeGreaterThanOrEqual(2);
    expect(rows[rows.length - 1] - rows[0]).toBeGreaterThanOrEqual(2);

    expect(events.some((e) => e.type === 'machine.statusChanged' &&
      (e.payload as { machineId: string; status: string }).machineId === 'tractor-yard' &&
      (e.payload as { status: string }).status === 'working')).toBe(true);
    expect(events.some((e) => e.type === 'field.stageChanged' &&
      (e.payload as { to: string }).to === 'cultivated')).toBe(true);
  });

  it('ships four 60x50 fields with 12-18 serpentine passes', () => {
    const seeds = createDefaultFields();
    expect(seeds.map((seed) => seed.id)).toEqual(['field-a', 'field-b', 'field-c', 'field-d']);
    expect(seeds.every((seed) => seed.bounds.width === 60 && seed.bounds.depth === 50)).toBe(true);
    expect(seeds[0]).toMatchObject({ name: 'Nord-Weizen', crop: 'wheat', bounds: { x: -66, z: 14 }, stage: 'ready', progress: 0.9 });
    expect(seeds[1]).toMatchObject({ name: 'Ost-Mais', crop: 'corn', bounds: { x: 2, z: 14 }, stage: 'idle' });
    expect(seeds[2]).toMatchObject({ name: 'West-Gras', crop: 'grass', bounds: { x: -66, z: 78 }, stage: 'growing', progress: 0.5 });
    expect(seeds[3]).toMatchObject({ name: 'Süd-Weizen', crop: 'wheat', bounds: { x: 2, z: 78 }, stage: 'idle' });

    const fields = createSimulation().getSnapshot().fields;
    expect(fields).toHaveLength(4);
    expect(fields.every((field) => field.bounds.width === 60 && field.bounds.depth === 50)).toBe(true);

    const path = serpentinePath(seeds[1].bounds);
    expect(path.length / 2).toBeGreaterThanOrEqual(12);
    expect(path.length / 2).toBeLessThanOrEqual(18);
    expect(path.every((p) => p.x >= 2 && p.x <= 62 && p.z >= 14 && p.z <= 64)).toBe(true);
  });

  it('reaches a 60x50 field from the yard and changes serpentine section', () => {
    const sim = createSimulation({
      tickMs: 50,
      fields: [{ id: 'big', name: 'Big', crop: 'corn', bounds: { x: 2, z: 14, width: 60, depth: 50 } }],
      machines: [{ id: 'tractor-big', kind: 'tractor', position: { x: 46, y: 0, z: -6 } }],
      autoPlan: false,
      machine: { speedUnitsPerMs: 0.0075, lowFuelThreshold: 1, routeFuelPerMs: 0.0005, workFuelPerMs: 0.0005 },
    });
    sim.dispatch({ type: 'machine.assign', machineId: 'tractor-big', fieldId: 'big', job: 'cultivate' });
    const rows = new Set<number>();
    let firstWorkingTick = -1;
    for (let tick = 1; tick <= 400; tick += 1) {
      const machine = sim.tick().snapshot.machines[0];
      if (machine.status === 'working') {
        if (firstWorkingTick < 0) firstWorkingTick = tick;
        rows.add(Math.round(machine.position.z));
      }
    }
    expect(firstWorkingTick).toBeGreaterThan(0);
    expect(firstWorkingTick).toBeLessThan(300);
    expect(rows.size).toBeGreaterThanOrEqual(2);
  });

  it('applies viewer delivery and boost commands', () => {
    const plain = createSimulation({ autoPlan: false, fields: smallFields() });
    plain.dispatch({ type: 'machine.assign', machineId: 'tractor-1', fieldId: 'field-a', job: 'cultivate' });
    plain.tick();

    const boosted = createSimulation({ autoPlan: false, fields: smallFields() });
    boosted.dispatch({ type: 'viewer.effect', viewerId: 'viewer-1', effect: 'delivery' });
    boosted.dispatch({ type: 'viewer.effect', viewerId: 'viewer-1', effect: 'boost' });
    boosted.dispatch({ type: 'machine.assign', machineId: 'tractor-1', fieldId: 'field-a', job: 'cultivate' });
    boosted.tick();

    expect(boosted.getSnapshot().credits).toBe(220);
    const plainX = plain.getSnapshot().machines.find((m) => m.id === 'tractor-1')!.position.x;
    const boostX = boosted.getSnapshot().machines.find((m) => m.id === 'tractor-1')!.position.x;
    expect(boostX).toBeGreaterThan(plainX);
  });
});
