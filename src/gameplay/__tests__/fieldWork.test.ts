import { describe, expect, it } from 'vitest';
import { advanceFieldTime, fieldProgress, stageAfterJob } from '../fieldWork';
import { DEFAULT_FIELD_TIMINGS } from '../types';
import type { FieldState } from '../types';

const field = (stage: FieldState['stage'], crop: FieldState['crop'] = 'wheat'): FieldState => ({
  id: 'f1',
  name: 'Field One',
  crop,
  bounds: { x: 0, z: 0, width: 10, depth: 10 },
  stage,
  stageElapsedMs: 0,
});

describe('field work FSM', () => {
  it('applies only the job matching the current demand', () => {
    const idle = field('idle');
    expect(stageAfterJob(idle, 'cultivate')).toEqual({ from: 'idle', to: 'cultivated' });
    expect(idle.stage).toBe('cultivated');
    expect(stageAfterJob(idle, 'cultivate')).toBeUndefined();
    expect(stageAfterJob(idle, 'seed')).toEqual({ from: 'cultivated', to: 'seeded' });
    const ready = field('ready');
    expect(stageAfterJob(ready, 'harvest')).toEqual({ from: 'ready', to: 'harvested' });
  });

  it('advances time-driven stages at exactly the configured durations', () => {
    const seeded = field('seeded');
    expect(advanceFieldTime(seeded, 2999, DEFAULT_FIELD_TIMINGS)).toBeUndefined();
    expect(advanceFieldTime(seeded, 1, DEFAULT_FIELD_TIMINGS)).toEqual({ from: 'seeded', to: 'growing' });

    const growing = field('growing');
    expect(advanceFieldTime(growing, 5999, DEFAULT_FIELD_TIMINGS)).toBeUndefined();
    expect(advanceFieldTime(growing, 1, DEFAULT_FIELD_TIMINGS)).toEqual({ from: 'growing', to: 'ready' });

    const harvested = field('harvested');
    expect(advanceFieldTime(harvested, 1500, DEFAULT_FIELD_TIMINGS)).toEqual({
      from: 'harvested',
      to: 'idle',
    });
  });

  it('reports bounded progress for time-driven stages', () => {
    const growing = field('growing');
    expect(fieldProgress(growing, DEFAULT_FIELD_TIMINGS)).toBe(0);
    growing.stageElapsedMs = 3000;
    expect(fieldProgress(growing, DEFAULT_FIELD_TIMINGS)).toBe(0.5);
    growing.stageElapsedMs = 99999;
    expect(fieldProgress(growing, DEFAULT_FIELD_TIMINGS)).toBe(1);
  });
});
