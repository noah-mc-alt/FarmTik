import { describe, expect, it } from 'vitest';
import { isYielding } from '../traffic';
import type { MachinePeer } from '../types';

const peer = (id: string, x: number, status: MachinePeer['status'] = 'routing'): MachinePeer => ({
  id,
  kind: 'tractor',
  status,
  position: { x, y: 0, z: 0 },
  fuel: 100,
});

describe('traffic right-of-way', () => {
  it('makes the higher id yield inside the traffic radius', () => {
    const a = peer('a', 0);
    const b = peer('b', 1);
    expect(isYielding(a, [a, b], 2.4)).toBe(false);
    expect(isYielding(b, [a, b], 2.4)).toBe(true);
  });

  it('makes moving machines yield to working machines', () => {
    const worker = peer('z-working', 0, 'working');
    const mover = peer('a-mover', 1);
    expect(isYielding(mover, [worker, mover], 2.4)).toBe(true);
  });

  it('ignores offline and parked machines', () => {
    const offline = peer('a-offline', 0, 'offline');
    const parked = peer('a-parked', 0, 'idle');
    const mover = peer('b-mover', 1);
    expect(isYielding(mover, [offline, mover], 2.4)).toBe(false);
    expect(isYielding(mover, [parked, mover], 2.4)).toBe(false);
    expect(isYielding(mover, [peer('a-far', 100), mover], 2.4)).toBe(false);
  });

  it('does not let two machines block each other', () => {
    const lower = peer('a', 0, 'blocked');
    const higher = peer('b', 1);
    expect(isYielding(higher, [lower, higher], 2.4)).toBe(true);
    // The blocked lower-id machine must not yield back to the blocked higher id.
    expect(isYielding({ ...lower, status: 'routing' }, [{ ...higher, status: 'blocked' }, lower], 2.4)).toBe(false);
  });

  it('only yields while routing', () => {
    const idle = peer('b', 1, 'idle');
    expect(isYielding(idle, [peer('a', 0), idle], 2.4)).toBe(false);
  });
});
