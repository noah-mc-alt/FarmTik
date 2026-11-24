/** German labels and small formatters. Pure functions, no DOM. */
import type { CropKind, ExpansionKind, FieldStage, MachineKind, MachineStatus } from '../types';
import type { Job, ViewerEffect } from './model';

export const FIELD_STAGE_LABEL: Record<FieldStage, string> = {
  idle: 'Brach',
  cultivated: 'Bearbeitet',
  seeded: 'Gesät',
  growing: 'Wachsend',
  ready: 'Erntereif',
  harvested: 'Geerntet',
};

export const MACHINE_KIND_LABEL: Record<MachineKind, string> = {
  tractor: 'Traktor',
  seeder: 'Sämaschine',
  harvester: 'Mähdrescher',
  trailer: 'Anhänger',
  yardRobot: 'Hofroboter',
};

export const MACHINE_STATUS_LABEL: Record<MachineStatus, string> = {
  idle: 'Bereit',
  routing: 'Unterwegs',
  working: 'Arbeitet',
  blocked: 'Blockiert',
  refueling: 'Tankt',
  offline: 'Offline',
};

export const CROP_LABEL: Record<CropKind, string> = {
  wheat: 'Weizen',
  corn: 'Mais',
  grass: 'Gras',
};

export const JOB_LABEL: Record<Job, string> = {
  cultivate: 'Pflügen',
  seed: 'Säen',
  harvest: 'Ernten',
};

export const EFFECT_LABEL: Record<ViewerEffect, string> = {
  boost: 'Boost',
  delivery: 'Lieferung',
  confetti: 'Konfetti',
};

export const VIEWER_KIND_LABEL: Record<'chat' | 'gift' | 'follow' | 'like', string> = {
  chat: 'Chat',
  gift: 'Geschenk',
  follow: 'Follow',
  like: 'Like',
};

export const EXPANSION_LABEL: Record<ExpansionKind, string> = {
  field: 'Neues Feld',
  silo: 'Neuer Silo',
  yard: 'Hof erweitert',
};

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function fmtPercent(value: number): string {
  return `${Math.round(clamp01(value) * 100)} %`;
}

export function fmtCredits(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  return `${new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 }).format(safe)} Cr`;
}

export function fmtValue(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  return new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 }).format(safe);
}

/** Epoch timestamps render as clock time, small simulation values as mm:ss. */
export function fmtSimTime(ms: number): string {
  if (!Number.isFinite(ms)) return '--:--';
  if (ms >= 1e12) {
    return new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  }
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function stageTone(stage: FieldStage): string {
  switch (stage) {
    case 'ready':
      return 'ready';
    case 'growing':
    case 'seeded':
      return 'active';
    case 'cultivated':
      return 'work';
    case 'harvested':
      return 'muted';
    default:
      return 'idle';
  }
}

export function statusTone(status: MachineStatus): string {
  switch (status) {
    case 'working':
    case 'routing':
      return 'active';
    case 'blocked':
      return 'warn';
    case 'refueling':
      return 'work';
    case 'offline':
      return 'muted';
    default:
      return 'idle';
  }
}
