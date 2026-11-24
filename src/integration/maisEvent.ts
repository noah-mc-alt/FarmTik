/** Pure helpers for the Mais-Event: a corn field becoming ready, or chat input. */
import type { FieldSnapshot } from '../types';

export interface MaisEvent {
  fieldId: string;
  fieldName: string;
  bonusCredits: number;
  source: 'ready' | 'chat';
}

export const MAIS_BONUS_CREDITS = 75;
const MAIS_CHAT = /(^|\W)mais(\W|$)/i;

/** A ready transition is a real event; an already-ready field never re-pays. */
export function maisEventOnReady(
  before: FieldSnapshot | undefined,
  after: FieldSnapshot
): MaisEvent | null {
  if (after.crop !== 'corn' || after.stage !== 'ready') return null;
  if (before?.stage === 'ready') return null;
  return {
    fieldId: after.id,
    fieldName: after.name,
    bonusCredits: MAIS_BONUS_CREDITS,
    source: 'ready',
  };
}

/** Chat "mais" announces the event; credits only come from real field work. */
export function maisEventFromChat(
  message: string,
  fields: readonly FieldSnapshot[]
): MaisEvent | null {
  if (!MAIS_CHAT.test(message)) return null;
  const candidates = fields.filter((field) => field.crop === 'corn');
  const field = candidates.find((entry) => entry.stage === 'ready') ?? candidates[0];
  if (!field) return null;
  return {
    fieldId: field.id,
    fieldName: field.name,
    bonusCredits: 0,
    source: 'chat',
  };
}
