import type { FieldStage, Vec3 } from '../types';
import type { FieldState, FieldTimings, JobKind } from './types';
import { demandFor } from './fieldDemand';

export interface StageChange {
  from: FieldStage;
  to: FieldStage;
}

export function fieldCenter(field: FieldState): Vec3 {
  return {
    x: field.bounds.x + field.bounds.width / 2,
    y: 0,
    z: field.bounds.z + field.bounds.depth / 2,
  };
}

/** Time-driven transitions that need no machine. */
export function advanceFieldTime(field: FieldState, dtMs: number, timings: FieldTimings): StageChange | undefined {
  field.stageElapsedMs += dtMs;
  let to: FieldStage | undefined;
  if (field.stage === 'seeded' && field.stageElapsedMs >= timings.germinationMs) {
    to = 'growing';
  } else if (field.stage === 'growing' && field.stageElapsedMs >= timings.growthMs[field.crop]) {
    to = 'ready';
  } else if (field.stage === 'harvested' && field.stageElapsedMs >= timings.resetMs) {
    to = 'idle';
  }
  if (!to) return undefined;
  const from = field.stage;
  field.stage = to;
  field.stageElapsedMs = 0;
  return { from, to };
}

const STAGE_AFTER_JOB: Record<JobKind, FieldStage> = {
  cultivate: 'cultivated',
  seed: 'seeded',
  harvest: 'harvested',
};

/** Apply a completed job only when it matches what the field actually needs. */
export function stageAfterJob(field: FieldState, kind: JobKind): StageChange | undefined {
  if (demandFor(field) !== kind) return undefined;
  const from = field.stage;
  const to = STAGE_AFTER_JOB[kind];
  field.stage = to;
  field.stageElapsedMs = 0;
  return { from, to };
}

/** Normalised 0..1 progress for the current field stage. */
export function fieldProgress(field: FieldState, timings: FieldTimings): number {
  const clamp = (n: number): number => Math.max(0, Math.min(1, n));
  switch (field.stage) {
    case 'seeded':
      return clamp(field.stageElapsedMs / timings.germinationMs);
    case 'growing':
      return clamp(field.stageElapsedMs / timings.growthMs[field.crop]);
    case 'harvested':
      return clamp(field.stageElapsedMs / timings.resetMs);
    case 'ready':
      return 1;
    default:
      return 0;
  }
}
