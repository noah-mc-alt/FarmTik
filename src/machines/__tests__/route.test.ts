import { describe, expect, it } from 'vitest';
import { advanceRoute, distance, planRoute, setRouteTo } from '../route';
import type { MachineState } from '../types';

function makeMachine(): MachineState {
  return {
    id: 'm1',
    kind: 'tractor',
    status: 'routing',
    position: { x: 0, y: 0, z: 0 },
    fuel: 100,
    route: [],
    routeIndex: 0,
    cargo: 0,
    intent: 'job',
    resumeIntent: 'standby',
    resumeStatus: 'idle',
    boostUntilMs: 0,
  };
}

describe('machine routing', () => {
  it('plans a deterministic two-leg Manhattan route', () => {
    expect(planRoute({ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 5 })).toEqual([
      { x: 10, y: 0, z: 0 },
      { x: 10, y: 0, z: 5 },
    ]);
    expect(planRoute({ x: 2, y: 0, z: 3 }, { x: 2, y: 0, z: 9 })).toEqual([
      { x: 2, y: 0, z: 9 },
    ]);
  });

  it('walks waypoints within a distance budget and reports arrival', () => {
    const m = makeMachine();
    setRouteTo(m, { x: 10, y: 0, z: 5 });
    expect(advanceRoute(m, 6, 0.1)).toBe(false);
    expect(m.position.x).toBeCloseTo(6, 6);
    expect(m.position.z).toBeCloseTo(0, 6);
    expect(advanceRoute(m, 20, 0.1)).toBe(true);
    expect(m.position).toEqual({ x: 10, y: 0, z: 5 });
    expect(m.route).toHaveLength(0);
  });

  it('treats a zero-length route as immediate arrival', () => {
    const m = makeMachine();
    setRouteTo(m, { x: 0, y: 0, z: 0 });
    expect(advanceRoute(m, 0, 0.1)).toBe(true);
  });

  it('computes euclidean distance', () => {
    expect(distance({ x: 0, y: 0, z: 0 }, { x: 3, y: 4, z: 0 })).toBe(5);
  });
});
