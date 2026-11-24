/**
 * Verbindlicher Hofplan als testseitige Plan-Konstante.
 * Die echte Platzierung liegt in src/integration (Boss-Ownership). Diese Datei
 * prüft die Plan-Invarianten rechnerisch; nach der Integration verdrahtet der
 * Boss YARD_PLAN auf das echte Modul, ohne die Tests umzuschreiben.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_YARD_PLAN } from '../../src/world/types';

export interface Footprint {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface YardItem {
  id: string;
  anchor: { x: number; z: number };
  footprint: Footprint;
  phase: 'current' | 'expansion';
}

export const YARD_AREA = { minX: 10, maxX: 112, minZ: -42, maxZ: 2 };

function rectangle(
  id: string,
  x: number,
  z: number,
  width: number,
  depth: number,
  phase: YardItem['phase'] = 'current'
): YardItem {
  return {
    id,
    anchor: { x, z },
    footprint: {
      minX: x - width / 2,
      maxX: x + width / 2,
      minZ: z - depth / 2,
      maxZ: z + depth / 2,
    },
    phase,
  };
}

function circle(
  id: string,
  x: number,
  z: number,
  radius: number,
  phase: YardItem['phase'] = 'current'
): YardItem {
  return {
    id,
    anchor: { x, z },
    footprint: { minX: x - radius, maxX: x + radius, minZ: z - radius, maxZ: z + radius },
    phase,
  };
}

/** Positionen sind Zentren; Maße entsprechen den Blender-Body-Grundrissen. */
export const YARD_PLAN: readonly YardItem[] = [
  rectangle('Hofhaus', 20, -32, 10.5, 9),
  rectangle('Kuhstall', 46, -32, 18, 11),
  rectangle('Scheune', 76, -32, 16, 12),
  circle('Silo-West', 70, -16, 2.4),
  circle('Silo-Ost', 78, -16, 2.4),
  rectangle('Bunkersilo', 92, -16, 16, 9),
  circle('Windmühle', 104, -28, 2),
  rectangle('Häcksler', 64, -5, 4.8, 3.6),
  rectangle('Abfahrer', 74, -5, 2.2, 5.4),
  rectangle('Heuballen', 86, -8, 4, 1.5),
  circle('Erweiterungssilo-1', 106, -16, 2.4, 'expansion'),
  circle('Erweiterungssilo-2', 112, -16, 2.4, 'expansion'),
];

/** Felder 40x30 an x=6/56 und z=14/54 zuzüglich Ausbaufelder z=94/134. */
export const YARD_FIELDS: readonly Footprint[] = [6, 56].flatMap((x) =>
  [14, 54, 94, 134].map((z) => ({
    minX: x,
    maxX: x + 40,
    minZ: z,
    maxZ: z + 30,
  }))
);

export function overlaps(a: Footprint, b: Footprint): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
}

function inside(rect: Footprint, area: Footprint): boolean {
  return (
    rect.minX >= area.minX &&
    rect.maxX <= area.maxX &&
    rect.minZ >= area.minZ &&
    rect.maxZ <= area.maxZ
  );
}

describe('Hofplan – Fläche und Anker', () => {
  it('legt jeden Anker innerhalb von x10..112 / z-42..2 ab', () => {
    for (const item of YARD_PLAN) {
      const { x, z } = item.anchor;
      expect(x, item.id).toBeGreaterThanOrEqual(YARD_AREA.minX);
      expect(x, item.id).toBeLessThanOrEqual(YARD_AREA.maxX);
      expect(z, item.id).toBeGreaterThanOrEqual(YARD_AREA.minZ);
      expect(z, item.id).toBeLessThanOrEqual(YARD_AREA.maxZ);
    }
  });

  it('hält die Grundrisse aller bestehenden Bauten vollständig in der Fläche', () => {
    const current = YARD_PLAN.filter((item) => item.phase === 'current');
    expect(current.length).toBeGreaterThan(0);
    for (const item of current) {
      expect(inside(item.footprint, YARD_AREA), item.id).toBe(true);
    }
  });

  it('verwendet eindeutige Bau-IDs und die vorgegebenen Maße', () => {
    const ids = YARD_PLAN.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(YARD_PLAN.find((item) => item.id === 'Hofhaus')?.footprint).toEqual({
      minX: 14.75, maxX: 25.25, minZ: -36.5, maxZ: -27.5,
    });
    expect(YARD_PLAN.find((item) => item.id === 'Kuhstall')?.footprint).toEqual({
      minX: 37, maxX: 55, minZ: -37.5, maxZ: -26.5,
    });
    expect(YARD_PLAN.find((item) => item.id === 'Scheune')?.footprint).toEqual({
      minX: 68, maxX: 84, minZ: -38, maxZ: -26,
    });
    expect(YARD_PLAN.find((item) => item.id === 'Bunkersilo')?.footprint).toEqual({
      minX: 84, maxX: 100, minZ: -20.5, maxZ: -11.5,
    });
  });
});

describe('Hofplan – Kollisionen', () => {
  it('überlappt keine zwei Gebäude-/Silo-Rechtecke', () => {
    for (let i = 0; i < YARD_PLAN.length; i += 1) {
      for (let j = i + 1; j < YARD_PLAN.length; j += 1) {
        const a = YARD_PLAN[i];
        const b = YARD_PLAN[j];
        expect(overlaps(a.footprint, b.footprint), `${a.id} / ${b.id}`).toBe(false);
      }
    }
  });

  it('schneidet kein Bau eine der Felder (z >= 14)', () => {
    for (const item of YARD_PLAN) {
      for (const [index, field] of YARD_FIELDS.entries()) {
        expect(overlaps(item.footprint, field), `${item.id} / Feld ${index}`).toBe(false);
      }
    }
    expect(Math.min(...YARD_FIELDS.map((field) => field.minZ))).toBe(14);
  });

  it('dokumentiert den bekannten Überstand des östlichen Erweiterungssilos', () => {
    const east = YARD_PLAN.find((item) => item.id === 'Erweiterungssilo-2');
    expect(east?.phase).toBe('expansion');
    expect((east?.footprint.maxX ?? 0) - YARD_AREA.maxX).toBeCloseTo(2.4, 5);
  });
});

describe('Hofplan – Verdrahtung auf das echte Modul', () => {
  const anchors: Record<string, string> = {
    Hofhaus: 'house',
    Kuhstall: 'cowBarn',
    Scheune: 'barn',
    'Silo-West': 'siloWest',
    'Silo-Ost': 'siloEast',
    Bunkersilo: 'bunker',
    Windmühle: 'windmill',
    'Erweiterungssilo-1': 'expansionSilo1',
    'Erweiterungssilo-2': 'expansionSilo2',
  };

  it('verwendet dieselbe Hoffläche wie die Welt', () => {
    expect(DEFAULT_YARD_PLAN.bounds).toEqual(YARD_AREA);
  });

  it('deckt alle Bau-Anker mit den echten Footprints ab', () => {
    for (const [testId, planId] of Object.entries(anchors)) {
      const expected = YARD_PLAN.find((item) => item.id === testId)?.anchor;
      const actual = DEFAULT_YARD_PLAN.footprints.find((item) => item.id === planId);
      expect(actual, planId).toBeDefined();
      expect(actual?.x, planId).toBeCloseTo(expected?.x ?? Number.NaN, 5);
      expect(actual?.z, planId).toBeCloseTo(expected?.z ?? Number.NaN, 5);
    }
  });
});
