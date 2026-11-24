/**
 * Laufzeit-Validatoren und Fixtures für die öffentlichen FarmTik-Verträge.
 *
 * Diese Datei spiegelt src/types/index.ts. Die Typimporte stellen sicher, dass
 * die Guards beim Kompilieren an die echten Verträge gebunden bleiben; die
 * Wertelisten sind die laufzeitfähige Entsprechung der TypeScript-Union-Typen.
 * Bei einer Vertragsänderung zuerst diese Datei, dann die Tests anpassen.
 */
import type {
  CropKind,
  FieldBounds,
  FieldSnapshot,
  FieldStage,
  GameCommand,
  GameSnapshot,
  MachineKind,
  MachineSnapshot,
  MachineStatus,
  Vec3,
} from '../../src/types';

export const FIELD_STAGES = [
  'idle',
  'cultivated',
  'seeded',
  'growing',
  'ready',
  'harvested',
] as const satisfies readonly FieldStage[];

export const MACHINE_KINDS = [
  'tractor',
  'seeder',
  'harvester',
  'trailer',
  'yardRobot',
] as const satisfies readonly MachineKind[];

export const MACHINE_STATUSES = [
  'idle',
  'routing',
  'working',
  'blocked',
  'refueling',
  'offline',
] as const satisfies readonly MachineStatus[];

export const CROP_KINDS = ['wheat', 'corn', 'grass'] as const satisfies readonly CropKind[];

export const ASSIGN_JOBS = ['cultivate', 'seed', 'harvest'] as const;
export const VIEWER_EFFECTS = ['boost', 'delivery', 'confetti'] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const isOneOf = <T extends string>(values: readonly T[], candidate: unknown): candidate is T =>
  typeof candidate === 'string' && (values as readonly string[]).includes(candidate);

export const isFieldStage = (value: unknown): value is FieldStage => isOneOf(FIELD_STAGES, value);
export const isMachineStatus = (value: unknown): value is MachineStatus =>
  isOneOf(MACHINE_STATUSES, value);
export const isMachineKind = (value: unknown): value is MachineKind => isOneOf(MACHINE_KINDS, value);
export const isCropKind = (value: unknown): value is CropKind => isOneOf(CROP_KINDS, value);

export function isVec3(value: unknown): value is Vec3 {
  return (
    isRecord(value) &&
    isFiniteNumber(value.x) &&
    isFiniteNumber(value.y) &&
    isFiniteNumber(value.z)
  );
}

export function isFieldBounds(value: unknown): value is FieldBounds {
  return (
    isRecord(value) &&
    isFiniteNumber(value.x) &&
    isFiniteNumber(value.z) &&
    isFiniteNumber(value.width) &&
    isFiniteNumber(value.depth)
  );
}

export function isFieldSnapshot(value: unknown): value is FieldSnapshot {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    isFieldStage(value.stage) &&
    isFiniteNumber(value.progress) &&
    isCropKind(value.crop) &&
    isFieldBounds(value.bounds)
  );
}

export function isMachineSnapshot(value: unknown): value is MachineSnapshot {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    isMachineKind(value.kind) &&
    isMachineStatus(value.status) &&
    isVec3(value.position) &&
    isFiniteNumber(value.fuel) &&
    (value.assignedFieldId === undefined || typeof value.assignedFieldId === 'string') &&
    (value.activeJobId === undefined || typeof value.activeJobId === 'string')
  );
}

export function isGameSnapshot(value: unknown): value is GameSnapshot {
  return (
    isRecord(value) &&
    value.version === 1 &&
    isFiniteNumber(value.simulatedAtMs) &&
    Array.isArray(value.fields) &&
    value.fields.every(isFieldSnapshot) &&
    Array.isArray(value.machines) &&
    value.machines.every(isMachineSnapshot) &&
    isFiniteNumber(value.credits)
  );
}

export function isGameCommand(value: unknown): value is GameCommand {
  if (!isRecord(value)) return false;
  switch (value.type) {
    case 'machine.assign':
      return (
        typeof value.machineId === 'string' &&
        typeof value.fieldId === 'string' &&
        isOneOf(ASSIGN_JOBS, value.job)
      );
    case 'viewer.effect':
      return typeof value.viewerId === 'string' && isOneOf(VIEWER_EFFECTS, value.effect);
    case 'game.pause':
      return typeof value.paused === 'boolean';
    default:
      return false;
  }
}

export function makeFieldSnapshot(overrides: Partial<FieldSnapshot> = {}): FieldSnapshot {
  return {
    id: 'field-1',
    name: 'Nordfeld',
    stage: 'idle',
    progress: 0,
    crop: 'wheat',
    bounds: { x: 0, z: 0, width: 12, depth: 8 },
    ...overrides,
  };
}

export function makeMachineSnapshot(overrides: Partial<MachineSnapshot> = {}): MachineSnapshot {
  return {
    id: 'tractor-1',
    kind: 'tractor',
    status: 'idle',
    position: { x: 0, y: 0, z: 0 },
    fuel: 1,
    ...overrides,
  };
}

export function makeGameSnapshot(overrides: Partial<GameSnapshot> = {}): GameSnapshot {
  return {
    version: 1,
    simulatedAtMs: 1_700_000_000_000,
    fields: [makeFieldSnapshot()],
    machines: [makeMachineSnapshot()],
    credits: 100,
    ...overrides,
  };
}
