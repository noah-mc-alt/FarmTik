/**
 * Dach-Invariants gegen tools/build_farm_models.py und das erzeugte GLB.
 * Prüft: First über Traufe, entgegengesetzte Dachneigungen, Giebelenden.
 * Es wird bewusst nichts als behoben markiert: die rein rechnerischen
 * Invariants sind grün, die visuelle Ausrichtung bleibt Sichtprüfung.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

interface GlbNode {
  name?: string;
  translation?: number[];
  rotation?: number[];
  scale?: number[];
  mesh?: number;
}

interface GlbJson {
  nodes: GlbNode[];
  meshes: Array<{
    name?: string;
    primitives: Array<{ attributes: { POSITION: number } }>;
  }>;
  accessors: Array<{ min?: number[]; max?: number[] }>;
}

const sourcePath = fileURLToPath(new URL('../../tools/build_farm_models.py', import.meta.url));
const glbPath = fileURLToPath(new URL('../../public/models/farm.glb', import.meta.url));
const source = readFileSync(sourcePath, 'utf8');
const glbBytes = readFileSync(glbPath);

function functionBody(name: string): string {
  const start = source.indexOf(`def ${name}(`);
  if (start < 0) throw new Error(`def ${name}() fehlt im Quelltext`);
  const from = source.indexOf('\n', start) + 1;
  const next = source.indexOf('\ndef ', from);
  return source.slice(from, next < 0 ? source.length : next);
}

function numbersOnLine(body: string, pattern: string): number[] {
  const match = body.match(new RegExp(pattern));
  if (!match) throw new Error(`Zeile ${pattern} fehlt`);
  return (match[0].match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
}

function parseGlb(): GlbJson {
  expect(glbBytes.readUInt32LE(0)).toBe(0x46546c67); // 'glTF'
  expect(glbBytes.readUInt32LE(16)).toBe(0x4e4f534a); // 'JSON'
  const length = glbBytes.readUInt32LE(12);
  return JSON.parse(glbBytes.subarray(20, 20 + length).toString('utf8')) as GlbJson;
}

const glb = parseGlb();

function node(name: string): GlbNode {
  const found = glb.nodes.find((entry) => entry.name === name);
  if (!found) throw new Error(`GLB-Knoten ${name} fehlt`);
  return found;
}

function meshExtent(name: string): { x: number; z: number } {
  const target = node(name);
  if (target.mesh === undefined) throw new Error(`${name} hat kein Mesh`);
  const accessor = glb.accessors[glb.meshes[target.mesh].primitives[0].attributes.POSITION];
  if (!accessor.min || !accessor.max) throw new Error(`${name}: keine Bounds`);
  return { x: accessor.max[0] - accessor.min[0], z: accessor.max[2] - accessor.min[2] };
}

/** Y-Komponente der lokalen +X-Achse eines Knotens nach seiner Rotation. */
function rotatedLocalX_Y(target: GlbNode): number {
  const [x, y, z, w] = target.rotation ?? [0, 0, 0, 1];
  return 2 * (x * y + z * w);
}

function yawDegrees(target: GlbNode): number {
  const rotation = target.rotation ?? [0, 0, 0, 1];
  return (2 * Math.atan2(rotation[2], rotation[3]) * 180) / Math.PI;
}

describe('Dach-Invariant im Quelltext', () => {
  const gable = functionBody('gable_roof');

  it('definiert einen positiven Firstanstieg über der Traufenhöhe', () => {
    expect(gable).toContain('rise = width * 0.22');
    const panelCenters = gable.match(/z \+ rise \/ 2/g) ?? [];
    expect(panelCenters).toHaveLength(2);
    expect(gable).toContain("name + '_Left'");
    expect(gable).toContain("name + '_Right'");
  });

  it('gibt den linken und rechten Paneel entgegengesetzte Neigungen', () => {
    const rotations = [...gable.matchAll(/rot=\(0\.0, (-?slope), 0\.0\)/g)].map((m) => m[1]);
    expect(rotations).toEqual(['-slope', 'slope']);
    expect(gable).toContain('slope = math.atan2(rise, half)');
  });

  it('legt First und Dachpaneele über die Gebäudetiefe (Giebelenden)', () => {
    const panels = gable.match(/\(panel, cover, 0\.36\)/g) ?? [];
    expect(panels).toHaveLength(2);
    expect(gable).toContain("name + '_Gable' + end");
    expect(gable).toContain("name + '_Ridge'");
    expect(gable).toContain('z + rise + 0.14');
    expect(gable).toContain('cover + 0.3');

    for (const [prefix, roofBase] of [['Barn', 6.7], ['House', 4.95]] as const) {
      const body = functionBody(prefix === 'Barn' ? 'barn' : 'farmhouse');
      const roof = numbersOnLine(body, String.raw`gable_roof\(root, '${prefix}_Roof'[^\n]*`);
      expect(roof[2]).toBeCloseTo(roofBase, 5);
      // Die Dachlänge deckt die Gebäudetiefe ab (cover = length + 2*overhang).
      expect(roof[4]).toBeGreaterThanOrEqual(roof[3] * 0.5);
    }
  });
});

describe('Dach-Invariant im GLB', () => {
  it('setzt den Firstknoten über die Dachhälften', () => {
    for (const prefix of ['Barn', 'House'] as const) {
      const ridge = node(`${prefix}_Roof_Ridge`).translation?.[1] ?? 0;
      const left = node(`${prefix}_Roof_Left`).translation?.[1] ?? 0;
      const right = node(`${prefix}_Roof_Right`).translation?.[1] ?? 0;
      expect(ridge).toBeGreaterThan(left);
      expect(ridge).toBeGreaterThan(right);
    }
  });

  it('dreht die Dachhälften entgegengesetzt und gleich stark', () => {
    for (const prefix of ['Barn', 'House'] as const) {
      const left = yawDegrees(node(`${prefix}_Roof_Left`));
      const right = yawDegrees(node(`${prefix}_Roof_Right`));
      expect(left * right).toBeLessThan(0);
      expect(Math.abs(Math.abs(left) - Math.abs(right))).toBeLessThan(0.5);
      expect(Math.abs(left)).toBeGreaterThan(5);
    }
  });

  it('deckt die Dachfläche die Giebelenden ab', () => {
    const names = glb.nodes.map((entry) => entry.name);
    expect(names).toContain('Barn_DoorLeft');
    expect(names).toContain('Barn_DoorRight');
    expect(names).toContain('House_Door');

    expect(meshExtent('Barn_Roof_Left').z).toBeGreaterThanOrEqual(meshExtent('Barn_Body').z);
    expect(meshExtent('Barn_Roof_Ridge').z).toBeGreaterThanOrEqual(meshExtent('Barn_Roof_Left').z);
    expect(meshExtent('House_Roof_Left').z).toBeGreaterThanOrEqual(meshExtent('House_Body').z);
    expect(meshExtent('House_Roof_Ridge').z).toBeGreaterThanOrEqual(meshExtent('House_Roof_Left').z);
  });

  it('neigt beide Dachhälften physikalisch zum First statt zur Traufe', () => {
    // Die linke Paneelhälfte liegt bei negativ x: ihre lokale +X-Kante ist die
    // innere Kante zum First. Bei der rechten Hälfte ist es die lokale -X-Kante.
    // Nur wenn diese Kanten ansteigen, steht ein Giebel statt einer Mulde.
    for (const prefix of ['Barn', 'House'] as const) {
      const left = node(`${prefix}_Roof_Left`);
      const right = node(`${prefix}_Roof_Right`);
      const panelY = left.translation?.[1] ?? 0;
      const ridgeY = node(`${prefix}_Roof_Ridge`).translation?.[1] ?? 0;
      const eaveY = node(`${prefix}_Roof_Eave_-1`).translation?.[1] ?? 0;

      expect(ridgeY).toBeGreaterThan(panelY);
      expect(panelY).toBeGreaterThan(eaveY);
      expect(rotatedLocalX_Y(left)).toBeGreaterThan(0.2);
      expect(rotatedLocalX_Y(right)).toBeLessThan(-0.2);
    }
  });
});
