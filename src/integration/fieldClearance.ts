/** Pure helpers for keeping scenery out of the real (including expansion) field bounds. */
import type { FieldSnapshot } from '../types';

export type FieldBounds = FieldSnapshot['bounds'];

/** Minimal-corner rectangle test with a margin, in world XZ units. */
export function insideField(
  x: number,
  z: number,
  bounds: FieldBounds,
  margin = 3
): boolean {
  return x >= bounds.x - margin
    && x <= bounds.x + bounds.width + margin
    && z >= bounds.z - margin
    && z <= bounds.z + bounds.depth + margin;
}

export function insideAnyField(
  x: number,
  z: number,
  fields: readonly FieldSnapshot[],
  margin = 3
): boolean {
  return fields.some((field) => insideField(x, z, field.bounds, margin));
}

/** Cheap change detector so instance matrices only rewrite when fields change. */
export function fieldSignature(fields: readonly FieldSnapshot[]): string {
  return fields
    .map((field) => `${field.id}:${field.bounds.x},${field.bounds.z},${field.bounds.width},${field.bounds.depth}`)
    .join('|');
}
