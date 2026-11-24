/** Headless checks for the large-field layout: lanes, field plots and tree clearance. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createWorld } from './index';
import {
  DEFAULT_FIELD_LANES,
  DEFAULT_FIELD_RECTS,
  DEFAULT_WORLD_LAYOUT,
  YARD_ENTRANCE_X,
} from './types';
import type { Rect2D } from './types';

function inside(x: number, z: number, rect: Rect2D, margin: number): boolean {
  return x >= rect.minX - margin && x <= rect.maxX + margin
    && z >= rect.minZ - margin && z <= rect.maxZ + margin;
}

function insideAny(x: number, z: number, rects: readonly Rect2D[], margin: number): boolean {
  return rects.some((rect) => inside(x, z, rect, margin));
}

function positions(name: string, scene: THREE.Scene): Array<[number, number]> {
  const object = scene.getObjectByName(name);
  if (!(object instanceof THREE.InstancedMesh)) throw new Error(`${name} missing`);
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const found: Array<[number, number]> = [];
  for (let i = 0; i < object.count; i += 1) {
    object.getMatrixAt(i, matrix);
    matrix.decompose(position, rotation, scale);
    found.push([position.x, position.z]);
  }
  return found;
}

describe('large-field layout constants', () => {
  it('uses the 560 m terrain and the extended field area', () => {
    expect(DEFAULT_WORLD_LAYOUT.terrainSize).toBe(560);
    expect(DEFAULT_WORLD_LAYOUT.fieldArea).toEqual({ minX: -72, maxX: 68, minZ: 10, maxZ: 262 });
    expect(DEFAULT_WORLD_LAYOUT.roadWidth).toBe(8);
    expect(DEFAULT_WORLD_LAYOUT.mainRoadZ).toBe(2);
  });

  it('exports six lanes with the yard entrance at x=61', () => {
    expect(DEFAULT_FIELD_LANES).toEqual([
      { minX: -100, maxX: 120, minZ: -2, maxZ: 6 },
      { minX: -6, maxX: 2, minZ: 2, maxZ: 199 },
      { minX: -80, maxX: 72, minZ: 67, maxZ: 75 },
      { minX: -80, maxX: 72, minZ: 131, maxZ: 139 },
      { minX: -80, maxX: 72, minZ: 195, maxZ: 203 },
      { minX: 57, maxX: 65, minZ: -2, maxZ: 2 },
    ]);
    expect(YARD_ENTRANCE_X).toBe(61);
    for (const lane of DEFAULT_FIELD_LANES) {
      expect(lane.maxX - lane.minX === 8 || lane.maxZ - lane.minZ === 8).toBe(true);
    }
  });

  it('lays out eight 60x50 fields without touching a lane', () => {
    expect(DEFAULT_FIELD_RECTS).toHaveLength(8);
    for (const field of DEFAULT_FIELD_RECTS) {
      expect(field.maxX - field.minX).toBe(60);
      expect(field.maxZ - field.minZ).toBe(50);
      for (const lane of DEFAULT_FIELD_LANES) {
        const touches = field.minX < lane.maxX && lane.minX < field.maxX
          && field.minZ < lane.maxZ && lane.minZ < field.maxZ;
        expect(touches).toBe(false);
      }
    }
  });
});

describe('vegetation clearance', () => {
  it('keeps every generated tree and bush out of fields and lanes', () => {
    const scene = new THREE.Scene();
    const world = createWorld(scene, { effects: false, seed: 4242, vegetationDensity: 2 });
    const trees = positions('tree-trunks', scene);
    const bushes = positions('roadside-bushes', scene);
    expect(trees.length).toBeGreaterThan(0);
    expect(bushes.length).toBeGreaterThan(0);
    for (const [x, z] of [...trees, ...bushes]) {
      expect(insideAny(x, z, DEFAULT_FIELD_RECTS, 4)).toBe(false);
      expect(insideAny(x, z, DEFAULT_FIELD_LANES, 3)).toBe(false);
      expect(Math.abs(x) > 80 || z > 266 || z < -46).toBe(true);
    }
    world.dispose();
  });

  it('generates the same vegetation for the same seed', () => {
    const firstScene = new THREE.Scene();
    const first = createWorld(firstScene, { effects: false, seed: 99 });
    const firstTrees = positions('tree-trunks', firstScene);
    first.dispose();

    const secondScene = new THREE.Scene();
    const second = createWorld(secondScene, { effects: false, seed: 99 });
    expect(positions('tree-trunks', secondScene)).toEqual(firstTrees);
    second.dispose();
  });
});
