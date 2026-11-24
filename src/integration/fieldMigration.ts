/**
 * Alte Spielstände enthalten Feldrechtecke aus früheren Plänen (40x30 auf den
 * heutigen Wegen). Die kanonischen Pläne sind die einzige Quelle für Geometrie;
 * Entwicklungsstand, Frucht und Fortschritt bleiben erhalten.
 */
import type { FieldSnapshot } from '../types';

type FieldBounds = FieldSnapshot['bounds'];
type Located = { id: string; bounds: FieldBounds };

export function migrateFieldBounds<T extends Located>(
  saved: readonly T[],
  canonical: readonly Located[]
): T[] {
  const byId = new Map(canonical.map((field) => [field.id, field.bounds]));
  return saved
    .filter((field) => byId.has(field.id))
    .map((field) => ({ ...field, bounds: { ...byId.get(field.id)! } }));
}
