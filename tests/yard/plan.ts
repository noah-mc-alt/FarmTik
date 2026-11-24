/**
 * Verbindlicher Hofplan v2 als testseitige Plan-Konstante.
 * Die echte Platzierung liegt in src/ (Boss-Ownership). Die Tests in tests/yard
 * prüfen die Plan-Invarianten rechnerisch; nach der Integration verdrahtet der
 * Boss diese Konstanten auf das echte Modul.
 */
export interface Footprint {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface FieldAnchor {
  id: string;
  x: number;
  z: number;
  phase: 'base' | 'expansion';
}

export const YARD_AREA: Footprint = { minX: 10, maxX: 112, minZ: -42, maxZ: 2 };
export const FIELD_AREA: Footprint = { minX: -72, maxX: 68, minZ: 10, maxZ: 262 };
export const FIELD_SIZE = { width: 60, depth: 50 };

/** (x, z) sind Mindestecken, wie in FieldBounds. */
export const FIELD_ANCHORS: readonly FieldAnchor[] = [
  { id: 'field-a', x: -66, z: 14, phase: 'base' },
  { id: 'field-b', x: 2, z: 14, phase: 'base' },
  { id: 'field-c', x: -66, z: 78, phase: 'base' },
  { id: 'field-d', x: 2, z: 78, phase: 'base' },
  { id: 'field-e', x: -66, z: 142, phase: 'expansion' },
  { id: 'field-f', x: 2, z: 142, phase: 'expansion' },
  { id: 'field-g', x: -66, z: 206, phase: 'expansion' },
];

export const FIELDS: readonly (Footprint & { id: string })[] = FIELD_ANCHORS.map((anchor) => ({
  id: anchor.id,
  minX: anchor.x,
  maxX: anchor.x + FIELD_SIZE.width,
  minZ: anchor.z,
  maxZ: anchor.z + FIELD_SIZE.depth,
}));

/** z=2 Breite 8; Einfahrt bei x=61; Mittelspur x=-2 Breite 8, z=2..199. */
export const HAUPTSTRASSE: Footprint = { minX: 10, maxX: 112, minZ: -2, maxZ: 6 };
export const EINFAHRT: Footprint = { minX: 57, maxX: 65, minZ: -2, maxZ: 6 };
export const MITTELSPUR: Footprint = { minX: -6, maxX: 2, minZ: 2, maxZ: 199 };
export const QUERSPUREN: readonly Footprint[] = [71, 135, 199].map((z) => ({
  minX: -80,
  maxX: 72,
  minZ: z - 4,
  maxZ: z + 4,
}));
export const STRASSEN: readonly Footprint[] = [
  HAUPTSTRASSE,
  EINFAHRT,
  MITTELSPUR,
  ...QUERSPUREN,
];

export function overlaps(a: Footprint, b: Footprint): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
}

export function inside(rect: Footprint, area: Footprint): boolean {
  return (
    rect.minX >= area.minX &&
    rect.maxX <= area.maxX &&
    rect.minZ >= area.minZ &&
    rect.maxZ <= area.maxZ
  );
}
