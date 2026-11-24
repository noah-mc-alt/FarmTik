import type { Vec3 } from '../types';
import type { MachineState } from '../machines/types';
import { distance } from '../machines/route';
import { demandFor, demandScore } from './fieldDemand';
import { createJob, jobKindForMachine } from './jobs';
import type { FieldState, JobState } from './types';

export interface FarmAiContext {
  timeMs: number;
  fields: readonly FieldState[];
  machines: readonly MachineState[];
  jobs: JobState[];
  nextJobId(): string;
  targetForField(fieldId: string): Vec3 | undefined;
  assign(machine: MachineState, job: JobState, target: Vec3): void;
}

/**
 * Autonomous planner: one job per unmet field demand, then assign each
 * pending job to the nearest idle machine of the matching kind. Ordering is
 * explicit so runs are reproducible without random seeds.
 */
export function planJobs(ctx: FarmAiContext): void {
  const orderedFields = [...ctx.fields].sort((a, b) => {
    const urgency = demandScore(b) - demandScore(a);
    return urgency !== 0 ? urgency : a.id.localeCompare(b.id);
  });

  for (const field of orderedFields) {
    const kind = demandFor(field);
    if (!kind) continue;
    const alreadyQueued = ctx.jobs.some(
      (job) => job.fieldId === field.id && job.kind === kind && job.status !== 'done',
    );
    if (alreadyQueued) continue;
    ctx.jobs.push(createJob(ctx.nextJobId(), field.id, kind, ctx.timeMs));
  }

  const pending = ctx.jobs
    .filter((job) => job.status === 'pending')
    .sort((a, b) => a.createdAtMs - b.createdAtMs || a.id.localeCompare(b.id));

  for (const job of pending) {
    const target = ctx.targetForField(job.fieldId);
    if (!target) continue;
    let best: MachineState | undefined;
    let bestDistance = Infinity;
    for (const machine of ctx.machines) {
      if (machine.status !== 'idle') continue;
      if (jobKindForMachine(machine.kind) !== job.kind) continue;
      const d = distance(machine.position, target);
      if (d < bestDistance - 1e-9 || (Math.abs(d - bestDistance) <= 1e-9 && best && machine.id < best.id)) {
        best = machine;
        bestDistance = d;
      }
    }
    if (!best) continue;
    ctx.assign(best, job, target);
  }
}
