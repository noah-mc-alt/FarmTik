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
  /** Plain chat text, when the bridge supplies it. Commands like "join" live here. */
  message?: string;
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

/** Dynamic farm growth shared contracts (Boss-owned, used by all tracks). */

export type ExpansionKind = 'field' | 'silo' | 'yard';

export interface FieldExpansionPlan {
  name: string;
  crop: CropKind;
  width: number;
  depth: number;
  /** Preferred minimum corner; the system finds a free slot near it. */
  anchor: Vec3;
}

export interface SiloExpansionPlan {
  name: string;
  crop: CropKind;
  capacity: number;
  position: Vec3;
}

export interface GoalDefinition {
  id: string;
  label: string;
  /** Which event advances this goal. `any` counts every TikTok event. */
  source: TikTokInboundEvent['kind'] | 'any' | 'harvest';
  target: number;
  rewardCredits: number;
  expansion: ExpansionKind;
  plan?: FieldExpansionPlan | SiloExpansionPlan;
}

export interface GoalProgress {
  id: string;
  label: string;
  progress: number;
  target: number;
  status: 'active' | 'completed';
  completedAtMs?: number;
  /** Reward for completing this goal; shown in the dashboard. */
  rewardCredits?: number;
}

export interface SiloState {
  id: string;
  name: string;
  crop: CropKind;
  capacity: number;
  fill: number;
  position: Vec3;
}

export interface ExpansionSnapshot {
  version: 1;
  stage: number;
  goals: GoalProgress[];
  fields: FieldSnapshot[];
  silos: SiloState[];
  completedGoalIds: string[];
}

/** One GoalManager + expansion system; never a second parallel goal tracker. */
export interface ExpansionSystemApi {
  getSnapshot(): ExpansionSnapshot;
  applyViewerEvent(event: TikTokInboundEvent): void;
  applyHarvest(field: FieldSnapshot, amount: number): void;
  subscribe(listener: (snapshot: ExpansionSnapshot) => void): () => void;
  dispose(): void;
}

/** Minimal store surface used by UI and persistence; implemented in src/core. */
export interface GameStateStore {
  getSnapshot(): GameSnapshot;
  subscribe(listener: (snapshot: GameSnapshot) => void): () => void;
  dispatch(command: GameCommand): void;
}
