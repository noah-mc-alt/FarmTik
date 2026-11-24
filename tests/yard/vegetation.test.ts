/**
 * Baum-Exclusion rechnerisch gegen den verbindlichen Plan v2.
 * Bäume dürfen nur |x|>80 oder z>266 oder z<-46 stehen – zusätzlich nie auf
 * Feld, Straße oder Hof. Die Konstanten kommen aus tests/yard/yardPlan.ts.
 */
import { describe, expect, it } from 'vitest';
import {
  FIELDS,
  FIELD_AREA,
  HAUPTSTRASSE,
  STRASSEN,
  YARD_AREA,
  type Footprint,
} from './plan';

const TREE_BAND = { absX: 80, zMax: 266, zMin: -46 };

function inTreeBand(x: number, z: number): boolean {
  return Math.abs(x) > TREE_BAND.absX || z > TREE_BAND.zMax || z < TREE_BAND.zMin;
}

function inRect(rect: Footprint, x: number, z: number): boolean {
  return x >= rect.minX && x <= rect.maxX && z >= rect.minZ && z <= rect.maxZ;
}

function inAny(rects: readonly Footprint[], x: number, z: number): boolean {
  return rects.some((rect) => inRect(rect, x, z));
}

/** Vollständige Exclusion: Band UND kein Feld, keine Straße, kein Hof. */
export function treeAllowed(x: number, z: number): boolean {
  return (
    inTreeBand(x, z) &&
    !inAny(FIELDS, x, z) &&
    !inAny(STRASSEN, x, z) &&
    !inRect(YARD_AREA, x, z)
  );
}

function samples(rect: Footprint): Array<[number, number]> {
  const points: Array<[number, number]> = [];
  for (const fx of [0, 0.25, 0.5, 0.75, 1]) {
    for (const fz of [0, 0.25, 0.5, 0.75, 1]) {
      points.push([
        rect.minX + (rect.maxX - rect.minX) * fx,
        rect.minZ + (rect.maxZ - rect.minZ) * fz,
      ]);
    }
  }
  return points;
}

describe('Vegetation – Baumzonen', () => {
  it('hält die Baum-Zonen vom fieldArea getrennt', () => {
    expect(FIELD_AREA.minX).toBeGreaterThan(-TREE_BAND.absX);
    expect(FIELD_AREA.maxX).toBeLessThan(TREE_BAND.absX);
    expect(FIELD_AREA.minZ).toBeGreaterThan(TREE_BAND.zMin);
    expect(FIELD_AREA.maxZ).toBeLessThan(TREE_BAND.zMax);
    for (const [x, z] of samples(FIELD_AREA)) {
      expect(inTreeBand(x, z), `${x}/${z}`).toBe(false);
    }
  });

  it('erlaubt keinen Baum auf einem der sieben Felder', () => {
    for (const field of FIELDS) {
      for (const [x, z] of samples(field)) {
        expect(treeAllowed(x, z), `${field.id} ${x}/${z}`).toBe(false);
      }
    }
  });

  it('erlaubt keinen Baum auf Straßen – auch nicht am östlichen Ende der Hauptstraße', () => {
    for (const road of STRASSEN) {
      for (const [x, z] of samples(road)) {
        expect(treeAllowed(x, z), `${x}/${z}`).toBe(false);
      }
    }
    // Die rechte Haupstraße liegt selbst in der x>80-Baumzone: die Straßen-
    // Exclusion muss also zusätzlich greifen.
    expect(inTreeBand(HAUPTSTRASSE.maxX, 2)).toBe(true);
    expect(treeAllowed(HAUPTSTRASSE.maxX, 2)).toBe(false);
  });

  it('erlaubt keinen Baum im Hof', () => {
    for (const [x, z] of samples(YARD_AREA)) {
      expect(treeAllowed(x, z), `${x}/${z}`).toBe(false);
    }
  });

  it('lässt Bäume in den vorgesehenen Zonen zu', () => {
    expect(treeAllowed(100, -60)).toBe(true);
    expect(treeAllowed(-100, 100)).toBe(true);
    expect(treeAllowed(0, 300)).toBe(true);
  });

  it('behandelt die Zonengrenzen als Ausschluss (strikt)', () => {
    expect(inTreeBand(80, 0)).toBe(false);
    expect(inTreeBand(-80, 0)).toBe(false);
    expect(inTreeBand(0, 266)).toBe(false);
    expect(inTreeBand(0, -46)).toBe(false);
    expect(inTreeBand(80.01, 0)).toBe(true);
  });
});
