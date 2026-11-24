import { describe, expect, it } from 'vitest';
import type { FieldSnapshot } from '../../src/types';
import {
  MAIS_BONUS_CREDITS,
  maisEventFromChat,
  maisEventOnReady,
} from '../../src/integration/maisEvent';

const field = (overrides: Partial<FieldSnapshot> = {}): FieldSnapshot => ({
  id: 'field-b',
  name: 'Ost-Mais',
  crop: 'corn',
  stage: 'growing',
  progress: 0.8,
  bounds: { x: 56, z: 14, width: 40, depth: 30 },
  ...overrides,
});

describe('Mais-Event', () => {
  it('fires exactly once when a corn field becomes ready', () => {
    const before = field({ stage: 'growing' });
    const after = field({ stage: 'ready' });
    expect(maisEventOnReady(before, after)).toEqual({
      fieldId: 'field-b',
      fieldName: 'Ost-Mais',
      bonusCredits: MAIS_BONUS_CREDITS,
      source: 'ready',
    });
    expect(maisEventOnReady(after, after)).toBeNull();
  });

  it('ignores other crops and stages', () => {
    expect(maisEventOnReady(field(), field({ crop: 'wheat', stage: 'ready' }))).toBeNull();
    expect(maisEventOnReady(field(), field())).toBeNull();
    expect(maisEventOnReady(field(), field({ stage: 'harvested' }))).toBeNull();
  });

  it('announces the event from chat without paying credits twice', () => {
    const fields = [field(), field({ id: 'field-f', name: 'Feld 6 · Mais', stage: 'ready' })];
    expect(maisEventFromChat('hallo', fields)).toBeNull();
    const event = maisEventFromChat('MAIS!', fields);
    expect(event?.fieldId).toBe('field-f');
    expect(event?.bonusCredits).toBe(0);
    expect(event?.source).toBe('chat');
  });

  it('does not announce anything when no corn field exists', () => {
    expect(maisEventFromChat('mais', [field({ crop: 'wheat' })])).toBeNull();
  });
});
