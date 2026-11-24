/** Tests gegen den verbindlichen Hofplan v2 (Konstanten in tests/yard/plan.ts). */
import { describe, expect, it } from 'vitest';
import { DEFAULT_YARD_PLAN } from '../../src/world/types';
import {
  EINFAHRT,
  FIELD_ANCHORS,
  FIELDS,
  FIELD_AREA,
  HAUPTSTRASSE,
  MITTELSPUR,
  QUERSPUREN,
  STRASSEN,
  YARD_AREA,
  inside,
  overlaps,
} from './plan';

describe('Großfelder – Plan v2', () => {
  it('definiert genau sieben Felder à 60x50 an den vorgegebenen Ankern', () => {
    expect(FIELD_ANCHORS).toHaveLength(7);
    expect(FIELD_ANCHORS.filter((field) => field.phase === 'base')).toHaveLength(4);
    expect(FIELD_ANCHORS.filter((field) => field.phase === 'expansion')).toHaveLength(3);
    for (const field of FIELDS) {
      expect(field.maxX - field.minX, field.id).toBe(60);
      expect(field.maxZ - field.minZ, field.id).toBe(50);
    }
    expect(FIELDS[0]).toMatchObject({ id: 'field-a', minX: -66, minZ: 14, maxX: -6, maxZ: 64 });
    expect(FIELDS[6]).toMatchObject({ id: 'field-g', minX: -66, minZ: 206, maxX: -6, maxZ: 256 });
  });

  it('legt die Felder paarweise überschneidungsfrei an', () => {
    for (let i = 0; i < FIELDS.length; i += 1) {
      for (let j = i + 1; j < FIELDS.length; j += 1) {
        expect(overlaps(FIELDS[i], FIELDS[j]), `${FIELDS[i].id} / ${FIELDS[j].id}`).toBe(false);
      }
    }
  });

  it('hält alle Felder innerhalb des fieldArea', () => {
    for (const field of FIELDS) {
      expect(inside(field, FIELD_AREA), field.id).toBe(true);
    }
  });

  it('schneidet kein Feld den Hof oder eine Straße', () => {
    for (const field of FIELDS) {
      expect(overlaps(field, YARD_AREA), `${field.id} / Hof`).toBe(false);
      for (const [index, road] of STRASSEN.entries()) {
        expect(overlaps(field, road), `${field.id} / Straße ${index}`).toBe(false);
      }
    }
  });

  it('legt die Straßen in die Lücken zwischen den Feldern', () => {
    const leftEdge = Math.max(...FIELDS.filter((f) => f.maxX < 0).map((f) => f.maxX));
    const rightEdge = Math.min(...FIELDS.filter((f) => f.minX > 0).map((f) => f.minX));
    expect(MITTELSPUR.minX).toBe(leftEdge);
    expect(MITTELSPUR.maxX).toBe(rightEdge);
    expect(MITTELSPUR.minZ).toBe(2);
    expect(MITTELSPUR.maxZ).toBe(199);
    expect(QUERSPUREN.map((road) => road.minZ)).toEqual([67, 131, 195]);
    expect(HAUPTSTRASSE.minZ).toBe(-2);
    expect(HAUPTSTRASSE.maxZ).toBe(6);
    expect(EINFAHRT.minX).toBeLessThanOrEqual(61);
    expect(EINFAHRT.maxX).toBeGreaterThanOrEqual(61);
    expect(inside({ minX: 61, maxX: 61, minZ: 2, maxZ: 2 }, HAUPTSTRASSE)).toBe(true);
  });
});

describe('Hofplan – Verdrahtung auf das echte Modul', () => {
  /** Anker aus dem verbindlichen Hofplan; der Test schützt vor Drift. */
  const ANCHORS: Record<string, { id: string; x: number; z: number }> = {
    Hofhaus: { id: 'house', x: 20, z: -32 },
    Kuhstall: { id: 'cowBarn', x: 46, z: -32 },
    Scheune: { id: 'barn', x: 76, z: -32 },
    'Silo-West': { id: 'siloWest', x: 70, z: -16 },
    'Silo-Ost': { id: 'siloEast', x: 78, z: -16 },
    Bunkersilo: { id: 'bunker', x: 92, z: -16 },
    Windmühle: { id: 'windmill', x: 104, z: -28 },
    'Erweiterungssilo-1': { id: 'expansionSilo1', x: 106, z: -16 },
    'Erweiterungssilo-2': { id: 'expansionSilo2', x: 112, z: -16 },
  };

  it('verwendet dieselbe Hoffläche wie die Welt', () => {
    expect(DEFAULT_YARD_PLAN.bounds).toEqual(YARD_AREA);
  });

  it('deckt alle Bau-Anker mit den echten Footprints ab', () => {
    for (const [label, expected] of Object.entries(ANCHORS)) {
      const actual = DEFAULT_YARD_PLAN.footprints.find((item) => item.id === expected.id);
      expect(actual, `${label} / ${expected.id}`).toBeDefined();
      expect(actual?.x, label).toBeCloseTo(expected.x, 5);
      expect(actual?.z, label).toBeCloseTo(expected.z, 5);
    }
  });
});
