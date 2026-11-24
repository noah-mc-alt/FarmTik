import { describe, expect, it } from 'vitest';
import { modelForJoin } from '../../src/integration/machineModels';

describe('Join-Fahrzeug', () => {
  it('nutzt den Häcksler nur für die Maisernte', () => {
    expect(modelForJoin('corn', 'harvest')).toBe('Chopper');
    expect(modelForJoin('corn', 'seed')).toBe('Tractor');
    expect(modelForJoin('corn', 'cultivate')).toBe('Tractor');
    expect(modelForJoin('wheat', 'harvest')).toBe('Tractor');
    expect(modelForJoin('grass', 'harvest')).toBe('Tractor');
  });
});
