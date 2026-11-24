/**
 * FarmTik public contracts. Shared by every module; changes require Boss review.
 * See ARCHITECTURE.md for the event and ownership contract.
 */

export type FieldStage =
  | 'idle'
  | 'cultivated'
  | 'seeded'
  | 'growing'
  | 'ready'
  | 'harvested';

export type MachineKind = 'tractor' | 'seeder' | 'harvester' | 'trailer' | 'yardRobot';
export type MachineStatus = 'idle' | 'routing' | 'working' | 'blocked' | 'refueling' | 'offline';
export type CropKind = 'wheat' | 'corn' | 'grass';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface FieldBounds {
  x: number;
  z: number;
  width: number;
  depth: number;
}

export interface FieldSnapshot {
  id: string;
  name: string;
  stage: FieldStage;
  progress: number;
  crop: CropKind;
  bounds: FieldBounds;
}

export interface MachineSnapshot {
  id: string;
  kind: MachineKind;
  status: MachineStatus;
  position: Vec3;
  fuel: number;
  assignedFieldId?: string;
  activeJobId?: string;
}

export interface GameSnapshot {
  version: 1;
  simulatedAtMs: number;
  fields: FieldSnapshot[];
  machines: MachineSnapshot[];
  credits: number;
}

export type GameCommand =
  | {
      type: 'machine.assign';
      machineId: string;
      fieldId: string;
      job: 'cultivate' | 'seed' | 'harvest';
    }
  | {
      type: 'viewer.effect';
      viewerId: string;
      effect: 'boost' | 'delivery' | 'confetti';
    }
  | { type: 'game.pause'; paused: boolean };

export interface DomainEvent<T = unknown> {
  type: string;
  atMs: number;
  payload: T;
}

export interface TikTokInboundEvent {
  kind: 'chat' | 'gift' | 'follow' | 'like';
  viewerId: string;
  displayName: string;
  value?: number;
}

/** Event payloads shared across module boundaries. */
export interface FieldStageChangedPayload {
  fieldId: string;
  from: FieldStage;
  to: FieldStage;
}

export interface MachineStatusChangedPayload {
  machineId: string;
  status: MachineStatus;
}

/** Minimal store surface used by UI and persistence; implemented in src/core. */
export interface GameStateStore {
  getSnapshot(): GameSnapshot;
  subscribe(listener: (snapshot: GameSnapshot) => void): () => void;
  dispatch(command: GameCommand): void;
}
