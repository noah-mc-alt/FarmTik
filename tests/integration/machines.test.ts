/**
 * Maschinen-Invariants gegen tools/build_farm_models.py und public/models/farm.glb.
 * Prüft: 17 Modellwurzeln, jede Maschine mit mindestens vier Wheel_* Knoten,
 * keine Maschine als einzelner Quader, gable_roof-Vertrag.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

interface GlbNode {
  name?: string;
  mesh?: number;
  children?: number[];
  rotation?: number[];
}

interface GlbJson {
  nodes: GlbNode[];
  scenes: Array<{ nodes: number[] }>;
}

const sourcePath = fileURLToPath(new URL('../../tools/build_farm_models.py', import.meta.url));
const glbPath = fileURLToPath(new URL('../../public/models/farm.glb', import.meta.url));
const source = readFileSync(sourcePath, 'utf8');
const glbBytes = readFileSync(glbPath);
const glb: GlbJson = (() => {
  expect(glbBytes.readUInt32LE(0)).toBe(0x46546c67);
  expect(glbBytes.readUInt32LE(16)).toBe(0x4e4f534a);
  const length = glbBytes.readUInt32LE(12);
  return JSON.parse(glbBytes.subarray(20, 20 + length).toString('utf8')) as GlbJson;
})();

const MODEL_ROOTS = [
  'Tractor', 'Harvester', 'Seeder', 'Trailer', 'YardRobot', 'Barn', 'Farmhouse', 'Silo',
  'BunkerSilo', 'Windmill', 'CowBarn', 'Cow', 'HayBale', 'FlowerStrip', 'Truck', 'Hauler', 'Chopper',
] as const;

const MACHINE_FUNCTIONS = [
  ['tractor', 'Tractor'],
  ['harvester', 'Harvester'],
  ['seeder', 'Seeder'],
  ['trailer', 'Trailer'],
  ['yard_robot', 'YardRobot'],
  ['truck', 'Truck'],
  ['hauler', 'Hauler'],
  ['chopper', 'Chopper'],
] as const;

function functionBody(name: string): string {
  const start = source.indexOf(`def ${name}(`);
  if (start < 0) throw new Error(`def ${name}() fehlt`);
  const from = source.indexOf('\n', start) + 1;
  const next = source.indexOf('\ndef ', from);
  return source.slice(from, next < 0 ? source.length : next);
}

function sourceModelNames(): string[] {
  const start = source.indexOf('MODELS = [');
  if (start < 0) throw new Error('MODELS-Liste fehlt');
  const end = source.indexOf(']', start);
  return [...source.slice(start, end).matchAll(/'([A-Z][A-Za-z]+)'/g)].map((match) => match[1]);
}

function glbRoot(name: string): GlbNode {
  const found = glb.nodes.find((node) => node.name === name);
  if (!found) throw new Error(`GLB-Wurzel ${name} fehlt`);
  return found;
}

function descendants(root: GlbNode): GlbNode[] {
  const result: GlbNode[] = [];
  const visit = (node: GlbNode): void => {
    for (const child of node.children ?? []) {
      const next = glb.nodes[child];
      if (!next) continue;
      result.push(next);
      visit(next);
    }
  };
  visit(root);
  return result;
}

const isWheel = (name: string | undefined): boolean =>
  Boolean(name?.startsWith('Wheel_') && !name.includes('Hub'));

describe('Maschinen – Modellkatalog', () => {
  it('deklariert genau die 17 Modellwurzeln im Quelltext', () => {
    expect(sourceModelNames()).toEqual([...MODEL_ROOTS]);
  });

  it('exportiert genau diese 17 Wurzeln im GLB', () => {
    const roots = glb.scenes[0].nodes.map((index) => glb.nodes[index].name);
    expect(new Set(roots)).toEqual(new Set<string>(MODEL_ROOTS));
    expect(roots).toHaveLength(17);
  });
});

/** yard_robot erzeugt seine vier Räder in einer Doppelschleife. */
function sourceWheelCount(body: string): number {
  const calls = (body.match(/wheel\(root,/g) ?? []).length;
  const looped = /for side in \(-1, 1\):[\s\S]*?for front in \(-1, 1\):[\s\S]*?wheel\(root,/.test(
    body
  );
  return calls + (looped ? 3 : 0);
}

describe('Maschinen – Räder und Bauteile', () => {
  it.each(MACHINE_FUNCTIONS)('%s erzeugt im Quelltext mindestens vier Wheel_* Teile', (fn) => {
    const body = functionBody(fn);
    expect(sourceWheelCount(body)).toBeGreaterThanOrEqual(4);
  });

  it.each(MACHINE_FUNCTIONS)('%s besteht im Quelltext aus mehreren Bauteilen', (fn) => {
    const body = functionBody(fn);
    const parts =
      (body.match(/box\(root,/g) ?? []).length +
      (body.match(/cyl\(root,/g) ?? []).length +
      (body.match(/cone\(root,/g) ?? []).length +
      (body.match(/sphere\(root,/g) ?? []).length +
      sourceWheelCount(body);
    expect(parts).toBeGreaterThanOrEqual(8);
  });

  it.each(MACHINE_FUNCTIONS)('%s hat im GLB mindestens vier Wheel_* Knoten', (_fn, rootName) => {
    const nodes = descendants(glbRoot(rootName));
    const wheels = nodes.filter((node) => isWheel(node.name));
    expect(wheels.length).toBeGreaterThanOrEqual(4);
    expect(wheels.some((node) => node.name?.includes('Hub'))).toBe(false);
  });

  it.each(MACHINE_FUNCTIONS)('%s ist im GLB kein einzelner Quader', (_fn, rootName) => {
    const meshes = descendants(glbRoot(rootName)).filter((node) => node.mesh !== undefined);
    expect(meshes.length).toBeGreaterThanOrEqual(8);
  });
});

describe('Maschinen – Dachvertrag', () => {
  it('definiert gable_roof mit zwei entgegengesetzten Paneelen', () => {
    const body = functionBody('gable_roof');
    expect(body).toContain("name + '_Left'");
    expect(body).toContain("name + '_Right'");
    const rotations = [...body.matchAll(/rot=\(0\.0, (-?slope), 0\.0\)/g)].map((m) => m[1]);
    expect(rotations).toEqual(['-slope', 'slope']);
    expect(body).toContain('name + \'_Ridge\'');
    expect(body).toContain('name + \'_Gable\'');
  });

  it('exportiert die Dachhälften mit entgegengesetzter Neigung', () => {
    for (const prefix of ['Barn', 'House'] as const) {
      const left = glbRoot(`${prefix}_Roof_Left`).rotation?.[2] ?? 0;
      const right = glbRoot(`${prefix}_Roof_Right`).rotation?.[2] ?? 0;
      expect(left * right).toBeLessThan(0);
      expect(Math.abs(left)).toBeGreaterThan(0.05);
    }
  });

  it.todo('verifiziert realistische Maschinenproportionen gegen Herstellerbilder');
});
