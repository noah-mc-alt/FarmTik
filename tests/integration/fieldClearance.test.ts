import { describe, expect, it } from 'vitest';
import type { FieldSnapshot } from '../../src/types';
import { fieldSignature, insideAnyField, insideField } from '../../src/integration/fieldClearance';

const field = (id: string, x: number, z: number): FieldSnapshot => ({
  id,
  name: id,
  crop: 'wheat',
  stage: 'idle',
  progress: 0,
  bounds: { x, z, width: 40, depth: 30 },
});

describe('Feld freihalten', () => {
  const bounds = field('field-a', 6, 14).bounds;

  it('erkennt Bäume im Feld und im Randbereich', () => {
    expect(insideField(20, 25, bounds)).toBe(true);
    expect(insideField(8, 16, bounds)).toBe(true);
    expect(insideField(4, 25, bounds)).toBe(true);
    expect(insideField(50, 25, bounds)).toBe(false);
    expect(insideField(20, 100, bounds)).toBe(false);
  });

  it('berücksichtigt auch Ausbaufelder', () => {
    const fields = [field('field-a', 6, 14), field('field-5', 6, 94)];
    expect(insideAnyField(20, 100, fields)).toBe(true);
    expect(insideAnyField(90, 100, fields)).toBe(false);
  });

  it('ändert die Signatur nur bei neuen oder verschobenen Feldern', () => {
    const fields = [field('field-a', 6, 14)];
    const before = fieldSignature(fields);
    expect(fieldSignature([field('field-a', 6, 14)])).toBe(before);
    expect(fieldSignature([...fields, field('field-5', 6, 94)])).not.toBe(before);
    expect(fieldSignature([field('field-a', 10, 14)])).not.toBe(before);
  });
});
