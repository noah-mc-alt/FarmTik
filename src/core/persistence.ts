import type { GameSnapshot } from '../types';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SnapshotPersistence {
  load(): GameSnapshot | null;
  save(snapshot: GameSnapshot): void;
  clear(): void;
}

const FIELD_STAGES = new Set(['idle', 'cultivated', 'seeded', 'growing', 'ready', 'harvested']);
const CROPS = new Set(['wheat', 'corn', 'grass']);
const MACHINE_KINDS = new Set(['tractor', 'seeder', 'harvester', 'trailer', 'yardRobot']);
const MACHINE_STATUSES = new Set(['idle', 'routing', 'working', 'blocked', 'refueling', 'offline']);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const isVec3 = (value: unknown): boolean =>
  isRecord(value) && isFiniteNumber(value.x) && isFiniteNumber(value.y) && isFiniteNumber(value.z);

/** Validates the schema-versioned save contract before it reaches the store. */
export function isValidSnapshot(value: unknown): value is GameSnapshot {
  if (!isRecord(value) || value.version !== 1) return false;
  if (!isFiniteNumber(value.simulatedAtMs) || !isFiniteNumber(value.credits)) return false;
  if (!Array.isArray(value.fields) || !Array.isArray(value.machines)) return false;

  return value.fields.every((field) =>
    isRecord(field) &&
    typeof field.id === 'string' && typeof field.name === 'string' &&
    typeof field.stage === 'string' && FIELD_STAGES.has(field.stage) &&
    isFiniteNumber(field.progress) &&
    typeof field.crop === 'string' && CROPS.has(field.crop) &&
    isRecord(field.bounds) && isFiniteNumber(field.bounds.x) && isFiniteNumber(field.bounds.z) &&
    isFiniteNumber(field.bounds.width) && isFiniteNumber(field.bounds.depth)
  ) && value.machines.every((machine) =>
    isRecord(machine) &&
    typeof machine.id === 'string' &&
    typeof machine.kind === 'string' && MACHINE_KINDS.has(machine.kind) &&
    typeof machine.status === 'string' && MACHINE_STATUSES.has(machine.status) &&
    isVec3(machine.position) && isFiniteNumber(machine.fuel)
  );
}

function resolveStorage(): StorageLike | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** localStorage-backed persistence. Version mismatch is treated as no valid save. */
export class LocalSnapshotPersistence implements SnapshotPersistence {
  constructor(
    private readonly storage: StorageLike | null = resolveStorage(),
    readonly key: string = 'farmtik.save.v1'
  ) {}

  load(): GameSnapshot | null {
    let raw: string | null = null;
    try {
      raw = this.storage?.getItem(this.key) ?? null;
    } catch (error) {
      throw new Error(`save read failed: ${String(error)}`);
    }
    if (raw === null) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (isValidSnapshot(parsed)) return parsed;
      this.clear();
      return null;
    } catch {
      this.clear();
      return null;
    }
  }

  save(snapshot: GameSnapshot): void {
    if (!isValidSnapshot(snapshot)) throw new Error('refusing to persist an invalid snapshot');
    if (!this.storage) return;
    this.storage.setItem(this.key, JSON.stringify(snapshot));
  }

  clear(): void {
    try {
      this.storage?.removeItem(this.key);
    } catch {
      // A failed clear is non-fatal: the invalid save is ignored on every load.
    }
  }
}
