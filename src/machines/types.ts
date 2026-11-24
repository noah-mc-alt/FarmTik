import type { MachineKind, MachineStatus, Vec3 } from '../types';

/** Deterministic, tunable parameters for the machine simulation. */
export interface MachineConfig {
  speedUnitsPerMs: number;
  routeFuelPerMs: number;
  workFuelPerMs: number;
  refuelRatePerMs: number;
  lowFuelThreshold: number;
  station: Vec3;
  trafficRadius: number;
  arrivalRadius: number;
}

export const DEFAULT_MACHINE_CONFIG: MachineConfig = {
  speedUnitsPerMs: 0.03,
  routeFuelPerMs: 0.008,
  workFuelPerMs: 0.015,
  refuelRatePerMs: 0.6,
  lowFuelThreshold: 25,
  station: { x: 0, y: 0, z: 0 },
  trafficRadius: 2.4,
  arrivalRadius: 1.2,
};

/** Why a machine is currently moving / what happens on arrival. */
export type MachineIntent = 'job' | 'refuel' | 'unload' | 'standby';

/** Internal mutable machine state. Never exposed to consumers. */
export interface MachineState {
  id: string;
  kind: MachineKind;
  status: MachineStatus;
  position: Vec3;
  fuel: number;
  /** Real field job (tractor / seeder / harvester). */
  jobId?: string;
  /** Machine supported by a trailer or yard robot. */
  supportTargetId?: string;
  route: Vec3[];
  routeIndex: number;
  cargo: number;
  intent: MachineIntent;
  /** Intent to restore after an involuntary refuelling detour. */
  resumeIntent: MachineIntent;
  resumeStatus: MachineStatus;
  boostUntilMs: number;
}

export interface MachineSeed {
  id: string;
  kind: MachineKind;
  position?: Vec3;
  fuel?: number;
}

/** Read-only view of a machine used for traffic and support targeting. */
export interface MachinePeer {
  id: string;
  kind: MachineKind;
  status: MachineStatus;
  position: Vec3;
  fuel: number;
  jobId?: string;
}

/** Context supplied by the owning simulation for one machine step. */
export interface MachineStepContext {
  dtMs: number;
  timeMs: number;
  config: MachineConfig;
  machines: readonly MachinePeer[];
  targetForJob(jobId: string): Vec3 | undefined;
  durationForJob(jobId: string): number;
  progressForJob(jobId: string): number | undefined;
  onJobProgress(jobId: string, progress: number): void;
  refuelPeer(machineId: string, amount: number): void;
  onCargoDelivered(amount: number): void;
}

export interface MachineStepResult {
  completedJobId?: string;
  statusChanged?: MachineStatus;
}
