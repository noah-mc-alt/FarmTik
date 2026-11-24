/**
 * Laufzeit-Guards und Fixtures für die M1-Expansionsverträge.
 * Spiegelt die Typen in src/types/index.ts (ExpansionSnapshot, ExpansionSystemApi,
 * GoalDefinition, GoalProgress, SiloState, FieldExpansionPlan, SiloExpansionPlan).
 */
import type {
  ExpansionKind,
  ExpansionSnapshot,
  FieldExpansionPlan,
  GoalDefinition,
  GoalProgress,
  SiloExpansionPlan,
  SiloState,
  TikTokInboundEvent,
} from '../../src/types';
import {
  isCropKind,
  isFieldSnapshot,
  isVec3,
} from './contracts';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const isOneOf = <T extends string>(values: readonly T[], candidate: unknown): candidate is T =>
  typeof candidate === 'string' && (values as readonly string[]).includes(candidate);

export const EXPANSION_KINDS = ['field', 'silo', 'yard'] as const satisfies readonly ExpansionKind[];
export const GOAL_SOURCES = [
  'chat', 'gift', 'follow', 'like', 'any', 'harvest',
] as const satisfies readonly GoalDefinition['source'][];
export const GOAL_STATUSES = ['active', 'completed'] as const satisfies readonly GoalProgress['status'][];
export const TIKTOK_KINDS = ['chat', 'gift', 'follow', 'like'] as const;

export function isTikTokInboundEvent(value: unknown): value is TikTokInboundEvent {
  return (
    isRecord(value) &&
    isOneOf(TIKTOK_KINDS, value.kind) &&
    typeof value.viewerId === 'string' &&
    typeof value.displayName === 'string' &&
    (value.value === undefined || isFiniteNumber(value.value))
  );
}

export function isFieldExpansionPlan(value: unknown): value is FieldExpansionPlan {
  return (
    isRecord(value) &&
    typeof value.name === 'string' &&
    isCropKind(value.crop) &&
    isFiniteNumber(value.width) && value.width > 0 &&
    isFiniteNumber(value.depth) && value.depth > 0 &&
    isVec3(value.anchor)
  );
}

export function isSiloExpansionPlan(value: unknown): value is SiloExpansionPlan {
  return (
    isRecord(value) &&
    typeof value.name === 'string' &&
    isCropKind(value.crop) &&
    isFiniteNumber(value.capacity) && value.capacity > 0 &&
    isVec3(value.position)
  );
}

export function isGoalDefinition(value: unknown): value is GoalDefinition {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.label === 'string' &&
    isOneOf(GOAL_SOURCES, value.source) &&
    isFiniteNumber(value.target) && value.target >= 0 &&
    isFiniteNumber(value.rewardCredits) && value.rewardCredits >= 0 &&
    isOneOf(EXPANSION_KINDS, value.expansion) &&
    (value.plan === undefined ||
      isFieldExpansionPlan(value.plan) ||
      isSiloExpansionPlan(value.plan))
  );
}

export function isGoalProgress(value: unknown): value is GoalProgress {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.label === 'string' &&
    isFiniteNumber(value.progress) &&
    isFiniteNumber(value.target) &&
    isOneOf(GOAL_STATUSES, value.status) &&
    (value.completedAtMs === undefined || isFiniteNumber(value.completedAtMs))
  );
}

export function isSiloState(value: unknown): value is SiloState {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    isCropKind(value.crop) &&
    isFiniteNumber(value.capacity) && value.capacity > 0 &&
    isFiniteNumber(value.fill) && value.fill >= 0 && value.fill <= value.capacity &&
    isVec3(value.position)
  );
}

export function isExpansionSnapshot(value: unknown): value is ExpansionSnapshot {
  return (
    isRecord(value) &&
    value.version === 1 &&
    isFiniteNumber(value.stage) && value.stage >= 0 &&
    Array.isArray(value.goals) && value.goals.every(isGoalProgress) &&
    Array.isArray(value.fields) && value.fields.every(isFieldSnapshot) &&
    Array.isArray(value.silos) && value.silos.every(isSiloState) &&
    Array.isArray(value.completedGoalIds) &&
    value.completedGoalIds.every((id): boolean => typeof id === 'string')
  );
}

export function makeViewerEvent(overrides: Partial<TikTokInboundEvent> = {}): TikTokInboundEvent {
  return {
    kind: 'chat',
    viewerId: 'viewer-1',
    displayName: 'Viewer Eins',
    ...overrides,
  };
}

export function makeFieldGoal(overrides: Partial<GoalDefinition> = {}): GoalDefinition {
  return {
    id: 'goal-field',
    label: 'Zuschauer-Meilenstein',
    source: 'chat',
    target: 3,
    rewardCredits: 50,
    expansion: 'field',
    plan: {
      name: 'West-Weizen',
      crop: 'wheat',
      width: 40,
      depth: 30,
      anchor: { x: 6, y: 0, z: 14 },
    },
    ...overrides,
  };
}

export function makeSiloGoal(overrides: Partial<GoalDefinition> = {}): GoalDefinition {
  return {
    id: 'goal-silo',
    label: 'Geschenk-Meilenstein',
    source: 'gift',
    target: 2,
    rewardCredits: 100,
    expansion: 'silo',
    plan: {
      name: 'Bunkersilo',
      crop: 'wheat',
      capacity: 250,
      position: { x: 100, y: 0, z: 100 },
    },
    ...overrides,
  };
}

export function makeExpansionSnapshot(overrides: Partial<ExpansionSnapshot> = {}): ExpansionSnapshot {
  return {
    version: 1,
    stage: 0,
    goals: [],
    fields: [],
    silos: [],
    completedGoalIds: [],
    ...overrides,
  };
}
