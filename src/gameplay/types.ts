import type {
  CropKind,
  FieldBounds,
  FieldStage,
  GameCommand,
  GameSnapshot,
} from '../types';
import type { MachineConfig, MachineSeed } from '../machines/types';

export type JobKind = 'cultivate' | 'seed' | 'harvest';
export type JobStatus = 'pending' | 'active' | 'done';

export interface JobState {
  id: string;
  fieldId: string;
  kind: JobKind;
  status: JobStatus;
  machineId?: string;
  progress: number;
  createdAtMs: number;
}

export interface FieldSeed {
  id: string;
  name: string;
  crop: CropKind;
  bounds: FieldBounds;
  stage?: FieldStage;
  progress?: number;
}

export interface FieldState {
  id: string;
  name: string;
  crop: CropKind;
  bounds: FieldBounds;
  stage: FieldStage;
  stageElapsedMs: number;
}

export interface FieldTimings {
  germinationMs: number;
  growthMs: Record<CropKind, number>;
  resetMs: number;
}

export const DEFAULT_FIELD_TIMINGS: FieldTimings = {
  germinationMs: 3000,
  growthMs: { wheat: 6000, corn: 9000, grass: 4000 },
  resetMs: 1500,
};

export interface EconomyConfig {
  jobRewards: Record<JobKind, number>;
  cropYield: Record<CropKind, number>;
  refuelCost: number;
}

export interface SimulationConfig {
  fields?: FieldSeed[];
  machines?: MachineSeed[];
  machine?: Partial<MachineConfig>;
  economy?: Partial<EconomyConfig>;
  fieldTimings?: Partial<FieldTimings>;
  jobDurationsMs?: Partial<Record<JobKind, number>>;
  tickMs?: number;
  credits?: number;
  /** false disables autonomous planning so commands alone drive the world. */
  autoPlan?: boolean;
}

export interface TickResult {
  snapshot: GameSnapshot;
  events: import('../types').DomainEvent[];
}

export interface Simulation {
  /** Advance one fixed simulation step. Without an argument uses `tickMs`. */
  tick(deltaMs?: number): TickResult;
  dispatch(command: GameCommand): void;
  getSnapshot(): GameSnapshot;
  /**
   * Add a field at runtime. A seed with an already-used id is ignored;
   * existing field, machine and job state is left untouched.
   */
  addField(seed: FieldSeed): void;
  /** Apply an external credit reward (e.g. a completed expansion goal). */
  addCredits(amount: number): void;
  readonly simulatedAtMs: number;
}

export type { GameCommand, GameSnapshot };
