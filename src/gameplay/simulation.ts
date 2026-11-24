import type {
  DomainEvent,
  FieldBounds,
  FieldSnapshot,
  FieldStage,
  GameCommand,
  GameSnapshot,
  MachineSnapshot,
  MachineStatus,
  Vec3,
} from '../types';
import { DEFAULT_MACHINE_CONFIG } from '../machines/types';
import type { MachineConfig, MachinePeer, MachineSeed, MachineState } from '../machines/types';
import { setRouteTo } from '../machines/route';
import { isYielding } from '../machines/traffic';
import { stepMachine } from '../machines/machineFsm';
import { DEFAULT_ECONOMY } from './economy';
import { planJobs } from './farmAi';
import { advanceFieldTime, fieldCenter, fieldProgress, stageAfterJob } from './fieldWork';
import { createJob, JOB_DURATIONS_MS } from './jobs';
import { DEFAULT_FIELD_TIMINGS } from './types';
import type {
  EconomyConfig,
  FieldState,
  FieldTimings,
  FieldSeed,
  JobKind,
  JobState,
  Simulation,
  SimulationConfig,
  TickResult,
} from './types';

export function createDefaultFields(): FieldSeed[] {
  // 60 x 50 m plots on the two lanes north of the yard; see the binding
  // layout in TEAM_TASKS: extension fields continue at z = 142 / 206.
  const size = { width: 60, depth: 50 };
  return [
    { id: 'field-a', name: 'Nord-Weizen', crop: 'wheat', bounds: { x: -66, z: 14, ...size }, stage: 'ready', progress: 0.9 },
    { id: 'field-b', name: 'Ost-Mais', crop: 'corn', bounds: { x: 2, z: 14, ...size }, stage: 'idle' },
    { id: 'field-c', name: 'West-Gras', crop: 'grass', bounds: { x: -66, z: 78, ...size }, stage: 'growing', progress: 0.5 },
    { id: 'field-d', name: 'Süd-Weizen', crop: 'wheat', bounds: { x: 2, z: 78, ...size }, stage: 'idle' },
  ];
}

export function createDefaultMachines(): MachineSeed[] {
  return [
    { id: 'tractor-1', kind: 'tractor', position: { x: 0, y: 0, z: 0 } },
    { id: 'seeder-1', kind: 'seeder', position: { x: 6, y: 0, z: 0 } },
    { id: 'harvester-1', kind: 'harvester', position: { x: -6, y: 0, z: 0 } },
    { id: 'trailer-1', kind: 'trailer', position: { x: 0, y: 0, z: 6 } },
    { id: 'yard-robot-1', kind: 'yardRobot', position: { x: 0, y: 0, z: -6 } },
  ];
}

function initialElapsed(field: FieldState, progress: number | undefined, timings: FieldTimings): number {
  const p = Math.max(0, Math.min(1, progress ?? 0));
  switch (field.stage) {
    case 'seeded':
      return p * timings.germinationMs;
    case 'growing':
      return p * timings.growthMs[field.crop];
    case 'harvested':
      return p * timings.resetMs;
    default:
      return 0;
  }
}

function createFieldState(seed: FieldSeed, timings: FieldTimings): FieldState {
  const field: FieldState = {
    id: seed.id,
    name: seed.name,
    crop: seed.crop,
    bounds: { ...seed.bounds },
    stage: seed.stage ?? 'idle',
    stageElapsedMs: 0,
  };
  field.stageElapsedMs = initialElapsed(field, seed.progress, timings);
  return field;
}

/** Serpentine work path: alternating passes along X, stepping forward in Z. */
export function serpentinePath(bounds: FieldBounds, rowCount?: number): Vec3[] {
  // A 50 m deep plot gets 17 narrow passes; keep small test plots at 8.
  const rows = Math.max(8, Math.min(18, Math.round(rowCount ?? bounds.depth / 3)));
  const inset = Math.min(2.5, Math.min(bounds.width, bounds.depth) * 0.12);
  const x0 = bounds.x + inset;
  const x1 = bounds.x + bounds.width - inset;
  const z0 = bounds.z + inset;
  const z1 = bounds.z + bounds.depth - inset;
  const path: Vec3[] = [];
  for (let row = 0; row < rows; row += 1) {
    const z = rows === 1 ? (z0 + z1) / 2 : z0 + ((z1 - z0) * row) / (rows - 1);
    const forward = row % 2 === 0;
    path.push({ x: forward ? x0 : x1, y: 0, z });
    path.push({ x: forward ? x1 : x0, y: 0, z });
  }
  return path;
}

function pathLength(path: Vec3[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i += 1) {
    total += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
  }
  return total;
}

class SimulationImpl implements Simulation {
  private timeMs = 0;
  private paused = false;
  private jobCounter = 0;
  private boostUntilMs = 0;
  private credits: number;
  private events: DomainEvent[] = [];
  private readonly fields: FieldState[];
  private readonly machines: MachineState[];
  private jobs: JobState[] = [];
  private readonly workPaths = new Map<string, Vec3[]>();
  private readonly workLengths = new Map<string, number>();
  private readonly machineConfig: MachineConfig;
  private readonly timings: FieldTimings;
  private readonly economy: EconomyConfig;
  private readonly jobDurations: Record<JobKind, number>;
  private readonly usePathDuration: boolean;
  private readonly tickMs: number;
  private readonly autoPlan: boolean;

  constructor(config: SimulationConfig = {}) {
    const station = DEFAULT_MACHINE_CONFIG.station;
    this.machineConfig = {
      ...DEFAULT_MACHINE_CONFIG,
      ...config.machine,
      station: { ...station, ...(config.machine?.station ?? {}) },
    };
    this.timings = {
      ...DEFAULT_FIELD_TIMINGS,
      ...config.fieldTimings,
      growthMs: { ...DEFAULT_FIELD_TIMINGS.growthMs, ...(config.fieldTimings?.growthMs ?? {}) },
    };
    this.economy = {
      ...DEFAULT_ECONOMY,
      ...config.economy,
      jobRewards: { ...DEFAULT_ECONOMY.jobRewards, ...(config.economy?.jobRewards ?? {}) },
      cropYield: { ...DEFAULT_ECONOMY.cropYield, ...(config.economy?.cropYield ?? {}) },
    };
    this.jobDurations = { ...JOB_DURATIONS_MS, ...config.jobDurationsMs };
    this.usePathDuration = config.jobDurationsMs === undefined;
    this.tickMs = Math.max(1, config.tickMs ?? 50);
    this.credits = config.credits ?? 200;
    this.autoPlan = config.autoPlan ?? true;

    const fieldSeeds = config.fields && config.fields.length > 0 ? config.fields : createDefaultFields();
    const seenFieldIds = new Set<string>();
    const uniqueFieldSeeds = fieldSeeds.filter((seed) => {
      if (seenFieldIds.has(seed.id)) return false;
      seenFieldIds.add(seed.id);
      return true;
    });
    this.fields = uniqueFieldSeeds.map((seed) => createFieldState(seed, this.timings));

    // An explicitly empty array means "no machines yet": they spawn on join.
    const machineSeeds = config.machines ? config.machines : createDefaultMachines();
    this.machines = machineSeeds.map((seed) => ({
      id: seed.id,
      kind: seed.kind,
      status: 'idle',
      position: { ...(seed.position ?? { x: 0, y: 0, z: 0 }) },
      fuel: Math.max(0, Math.min(100, seed.fuel ?? 100)),
      route: [],
      routeIndex: 0,
      cargo: 0,
      intent: 'standby',
      resumeIntent: 'standby',
      resumeStatus: 'idle',
      boostUntilMs: 0,
    }));
  }

  get simulatedAtMs(): number {
    return this.timeMs;
  }

  addField(seed: FieldSeed): void {
    if (this.fieldById(seed.id)) return;
    // Appending is enough: FieldDemand, FarmAI and FieldWork all read this
    // array every tick, and assignMachine builds the serpentine path from
    // the field bounds, so no existing state has to be rebuilt.
    this.fields.push(createFieldState(seed, this.timings));
  }

  addMachine(seed: MachineSeed): void {
    if (this.machines.some((machine) => machine.id === seed.id)) return;
    this.machines.push({
      id: seed.id,
      kind: seed.kind,
      status: 'idle',
      position: { ...(seed.position ?? { x: 0, y: 0, z: 0 }) },
      fuel: Math.max(0, Math.min(100, seed.fuel ?? 100)),
      route: [],
      routeIndex: 0,
      cargo: 0,
      intent: 'standby',
      resumeIntent: 'standby',
      resumeStatus: 'idle',
      boostUntilMs: 0,
    });
  }

  addCredits(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.credits += amount;
  }

  reviveMachine(machineId: string): boolean {
    const machine = this.machines.find((entry) => entry.id === machineId);
    if (!machine) return false;
    machine.fuel = Math.max(machine.fuel, 60);
    if (machine.status === 'offline') {
      machine.status = 'idle';
      machine.intent = 'standby';
      machine.jobId = undefined;
      machine.route = [];
      machine.routeIndex = 0;
    }
    return true;
  }

  private emit(type: string, payload: unknown): void {
    this.events.push({ type, atMs: this.timeMs, payload });
  }

  private emitField(fieldId: string, from: FieldStage, to: FieldStage): void {
    this.emit('field.stageChanged', { fieldId, from, to });
  }

  private emitMachine(machineId: string, status: MachineStatus): void {
    this.emit('machine.statusChanged', { machineId, status });
  }

  private nextJobId(): string {
    this.jobCounter += 1;
    return `job-${this.jobCounter}`;
  }

  private jobById(id: string): JobState | undefined {
    return this.jobs.find((job) => job.id === id);
  }

  private fieldById(id: string): FieldState | undefined {
    return this.fields.find((field) => field.id === id);
  }

  private targetForField(fieldId: string): Vec3 | undefined {
    const field = this.fieldById(fieldId);
    if (!field) return undefined;
    return { x: field.bounds.x + 2.5, y: 0, z: field.bounds.z + 2.5 };
  }

  private targetForJob(jobId: string): Vec3 | undefined {
    const job = this.jobById(jobId);
    if (!job) return undefined;
    const path = this.workPaths.get(jobId);
    if (!path || path.length === 0) return this.targetForField(job.fieldId);
    const index = Math.min(path.length - 1, Math.max(0, Math.floor(job.progress * path.length)));
    return path[index];
  }

  private peer(machine: MachineState): MachinePeer {
    return {
      id: machine.id,
      kind: machine.kind,
      status: machine.status,
      position: { ...machine.position },
      fuel: machine.fuel,
      jobId: machine.jobId,
    };
  }

  private assignMachine(machine: MachineState, job: JobState, target: Vec3): void {
    const field = this.fieldById(job.fieldId);
    const path = field ? serpentinePath(field.bounds) : [];
    if (path.length > 0) {
      this.workPaths.set(job.id, path);
      this.workLengths.set(job.id, pathLength(path));
    }
    job.status = 'active';
    job.machineId = machine.id;
    job.progress = 0;
    machine.jobId = job.id;
    machine.intent = 'job';
    setRouteTo(machine, path[0] ?? target);
    if (machine.status !== 'routing') {
      machine.status = 'routing';
      this.emitMachine(machine.id, 'routing');
    }
  }

  private plan(): void {
    planJobs({
      timeMs: this.timeMs,
      fields: this.fields,
      machines: this.machines,
      jobs: this.jobs,
      nextJobId: () => this.nextJobId(),
      targetForField: (id) => this.targetForField(id),
      assign: (machine, job, target) => this.assignMachine(machine, job, target),
    });
  }

  private resolveTraffic(): void {
    const peers = this.machines.map((machine) => this.peer(machine));
    for (const machine of this.machines) {
      if (machine.status === 'blocked') {
        const asResume: MachinePeer = { ...this.peer(machine), status: machine.resumeStatus };
        if (!isYielding(asResume, peers, this.machineConfig.trafficRadius)) {
          machine.status = machine.resumeStatus === 'blocked' ? 'routing' : machine.resumeStatus;
          this.emitMachine(machine.id, machine.status);
        }
      } else if (machine.status === 'routing' && isYielding(this.peer(machine), peers, this.machineConfig.trafficRadius)) {
        machine.resumeStatus = machine.status;
        machine.status = 'blocked';
        this.emitMachine(machine.id, 'blocked');
      }
    }
  }

  private completeJob(jobId: string): void {
    const job = this.jobById(jobId);
    if (!job || job.status === 'done') return;
    const field = this.fieldById(job.fieldId);
    if (field) {
      const change = stageAfterJob(field, job.kind);
      if (change) {
        this.emitField(field.id, change.from, change.to);
        this.credits += this.economy.jobRewards[job.kind];
        if (job.kind === 'harvest') {
          this.credits += this.economy.cropYield[field.crop];
        }
      }
    }
    job.status = 'done';
    job.progress = 1;
    this.workPaths.delete(jobId);
    this.workLengths.delete(jobId);
  }

  private pruneJobs(): void {
    if (this.jobs.length <= 200) return;
    const active = this.jobs.filter((job) => job.status !== 'done');
    const recentDone = this.jobs.filter((job) => job.status === 'done').slice(-20);
    this.jobs = [...active, ...recentDone];
  }

  tick(deltaMs?: number): TickResult {
    const dt = Math.max(0, deltaMs ?? this.tickMs);
    this.events = [];
    if (!this.paused && dt > 0) {
      this.timeMs += dt;

      for (const field of this.fields) {
        const change = advanceFieldTime(field, dt, this.timings);
        if (change) this.emitField(field.id, change.from, change.to);
      }

      if (this.autoPlan) this.plan();
      this.resolveTraffic();

      for (const machine of this.machines) {
        const previousStatus = machine.status;
        const result = stepMachine(machine, {
          dtMs: dt,
          timeMs: this.timeMs,
          config: this.machineConfig,
          machines: this.machines.map((m) => this.peer(m)),
          targetForJob: (id) => this.targetForJob(id),
          durationForJob: (id) => {
            if (this.usePathDuration) {
              const length = this.workLengths.get(id);
              if (length && length > 0) return Math.max(1500, length / this.machineConfig.speedUnitsPerMs);
            }
            const job = this.jobById(id);
            return job ? this.jobDurations[job.kind] : JOB_DURATIONS_MS.cultivate;
          },
          progressForJob: (id) => this.jobById(id)?.progress,
          onJobProgress: (id, progress) => {
            const job = this.jobById(id);
            if (job) job.progress = progress;
          },
          refuelPeer: (id, amount) => {
            const target = this.machines.find((m) => m.id === id);
            if (target) target.fuel = Math.min(100, target.fuel + amount);
          },
          onCargoDelivered: (amount) => {
            this.credits += amount;
          },
        });
        if (result.statusChanged) this.emitMachine(machine.id, result.statusChanged);
        if (previousStatus === 'refueling' && machine.status !== 'refueling') {
          this.credits -= this.economy.refuelCost;
        }
        if (machine.status === 'offline' && previousStatus !== 'offline' && machine.jobId) {
          // A stranded machine releases its job so the planner can reassign it.
          const strandedJob = this.jobById(machine.jobId);
          if (strandedJob) {
            strandedJob.status = 'pending';
            strandedJob.machineId = undefined;
            strandedJob.progress = 0;
          }
          machine.jobId = undefined;
          machine.intent = 'standby';
        }
        if (result.completedJobId) this.completeJob(result.completedJobId);
      }
      this.pruneJobs();
    }

    return { snapshot: this.getSnapshot(), events: [...this.events] };
  }

  dispatch(command: GameCommand): void {
    switch (command.type) {
      case 'game.pause':
        this.paused = command.paused;
        return;
      case 'viewer.effect':
        if (command.effect === 'delivery') {
          this.credits += 20;
        } else if (command.effect === 'boost') {
          this.boostUntilMs = this.timeMs + 5000;
          for (const machine of this.machines) machine.boostUntilMs = this.boostUntilMs;
        }
        return;
      case 'machine.assign': {
        const machine = this.machines.find((m) => m.id === command.machineId);
        const field = this.fieldById(command.fieldId);
        if (!machine || !field) return;
        for (const job of this.jobs) {
          if (job.machineId === machine.id && job.status === 'active') {
            job.status = 'pending';
            job.machineId = undefined;
          }
        }
        machine.jobId = undefined;
        const job = createJob(this.nextJobId(), field.id, command.job, this.timeMs);
        job.status = 'active';
        this.jobs.push(job);
        this.assignMachine(machine, job, fieldCenter(field));
        return;
      }
    }
  }

  getSnapshot(): GameSnapshot {
    const fields: FieldSnapshot[] = this.fields.map((field) => ({
      id: field.id,
      name: field.name,
      stage: field.stage,
      progress: Math.round(fieldProgress(field, this.timings) * 1000) / 1000,
      crop: field.crop,
      bounds: { ...field.bounds },
    }));
    const machines: MachineSnapshot[] = this.machines.map((machine) => {
      const job = machine.jobId ? this.jobById(machine.jobId) : undefined;
      return {
        id: machine.id,
        kind: machine.kind,
        status: machine.status,
        position: { ...machine.position },
        fuel: Math.round(machine.fuel * 100) / 100,
        assignedFieldId: job?.fieldId,
        activeJobId: machine.jobId,
      };
    });
    return {
      version: 1,
      simulatedAtMs: this.timeMs,
      fields,
      machines,
      credits: Math.round(this.credits * 100) / 100,
    };
  }
}

export function createSimulation(config: SimulationConfig = {}): Simulation {
  return new SimulationImpl(config);
}
