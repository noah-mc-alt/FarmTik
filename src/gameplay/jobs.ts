import type { MachineKind } from '../types';
import type { JobKind, JobState } from './types';

export const JOB_DURATIONS_MS: Record<JobKind, number> = {
  cultivate: 2400,
  seed: 1800,
  harvest: 3000,
};

const MACHINE_JOB: Partial<Record<MachineKind, JobKind>> = {
  tractor: 'cultivate',
  seeder: 'seed',
  harvester: 'harvest',
};

export function jobKindForMachine(kind: MachineKind): JobKind | undefined {
  return MACHINE_JOB[kind];
}

export function createJob(id: string, fieldId: string, kind: JobKind, atMs: number): JobState {
  return { id, fieldId, kind, status: 'pending', progress: 0, createdAtMs: atMs };
}
