/**
 * Verdrahtungstest: die sichtbaren Basisfelder und Wege müssen dem gemeinsamen
 * Großfeld-Plan entsprechen. Modul-Tests prüfen ihre Pläne je einzeln – dieser
 * Test verhindert, dass die Integrationsschicht stillschweigend alte Werte zeigt.
 */
import { describe, expect, it } from 'vitest';
import { createDefaultFields } from '../../src/gameplay';
import { DEFAULT_FIELD_LANES, DEFAULT_FIELD_RECTS } from '../../src/world/types';

describe('Integration – sichtbarer Großfeld-Plan', () => {
  it('verwendet für die Basisfelder die ersten vier Felder des Weltplans', () => {
    const fields = createDefaultFields();
    expect(fields).toHaveLength(4);
    fields.forEach((field, index) => {
      const rect = DEFAULT_FIELD_RECTS[index];
      expect(rect).toBeDefined();
      expect(field.bounds).toEqual({
        x: rect.minX,
        z: rect.minZ,
        width: rect.maxX - rect.minX,
        depth: rect.maxZ - rect.minZ,
      });
    });
  });

  it('hält alle acht Planfelder 60x50 und die Wege auf 8 m Breite', () => {
    expect(DEFAULT_FIELD_RECTS).toHaveLength(8);
    for (const rect of DEFAULT_FIELD_RECTS) {
      expect(rect.maxX - rect.minX).toBe(60);
      expect(rect.maxZ - rect.minZ).toBe(50);
    }
    expect(DEFAULT_FIELD_LANES).toHaveLength(6);
    for (const lane of DEFAULT_FIELD_LANES.slice(0, 5)) {
      const horizontal = lane.maxX - lane.minX > lane.maxZ - lane.minZ;
      expect(horizontal ? lane.maxZ - lane.minZ : lane.maxX - lane.minX).toBe(8);
    }
    // Hofeinfahrt: 8 m breit, von der Hauptstraße bis z=-2.
    expect(DEFAULT_FIELD_LANES[5]).toEqual({ minX: 57, maxX: 65, minZ: -2, maxZ: 2 });
  });
});
