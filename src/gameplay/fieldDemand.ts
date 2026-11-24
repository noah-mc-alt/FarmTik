import type { FieldState, JobKind } from './types';

/** Which real job a field currently needs; null means time alone advances it. */
export function demandFor(field: FieldState): JobKind | null {
  switch (field.stage) {
    case 'idle':
      return 'cultivate';
    case 'cultivated':
      return 'seed';
    case 'ready':
      return 'harvest';
    default:
      return null;
  }
}

/** Higher score means more urgent; used to order autonomous job creation. */
export function demandScore(field: FieldState): number {
  const kind = demandFor(field);
  if (kind === 'harvest') return 3;
  if (kind === 'seed') return 2;
  if (kind === 'cultivate') return 1;
  return 0;
}
