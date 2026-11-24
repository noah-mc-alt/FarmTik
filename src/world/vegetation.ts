/** Instanced trees, bushes and ground cover. Deterministic and density-controlled. */
import * as THREE from 'three';
import type { WorldAssets } from './assets';
import { createRng } from './random';
import { DEFAULT_FIELD_LANES, DEFAULT_FIELD_RECTS } from './types';
import type { Rect2D, WorldLayout } from './types';

export interface Vegetation {
  object: THREE.Group;
  dispose(): void;
}

type Position = [number, number];

function insideRect(x: number, z: number, rect: Rect2D, margin: number): boolean {
  return x >= rect.minX - margin && x <= rect.maxX + margin
    && z >= rect.minZ - margin && z <= rect.maxZ + margin;
}

function insideAny(x: number, z: number, rects: readonly Rect2D[], margin: number): boolean {
  return rects.some((rect) => insideRect(x, z, rect, margin));
}

export function createVegetation(
  assets: WorldAssets,
  layout: WorldLayout,
  groundHeight: (x: number, z: number) => number,
  seed: number,
  density: number,
): Vegetation {
  const group = new THREE.Group();
  group.name = 'world-vegetation';
  const rng = createRng(seed ^ 0x5bf03635);
  const limit = layout.terrainSize / 2 - 5;
  const fields = layout.fields ?? DEFAULT_FIELD_RECTS;
  const lanes = layout.lanes ?? DEFAULT_FIELD_LANES;
  const keep = (x: number, z: number): boolean => {
    if (Math.abs(x) > limit || Math.abs(z) > limit) return false;
    if (rng() > density) return false;
    // Vegetation lives only in the outer belt, never among fields or roads.
    if (!(Math.abs(x) > 80 || z > 266 || z < -46)) return false;
    const inFields = insideAny(x, z, fields, 4);
    const inYard = Math.abs(x - layout.yard.x) < layout.yard.width / 2 + 4
      && Math.abs(z - layout.yard.z) < layout.yard.depth / 2 + 4;
    const onRoad = insideAny(x, z, lanes, 3);
    return !inFields && !inYard && !onRoad;
  };

  const treePositions: Position[] = [];
  for (let x = -limit + 6; x <= limit - 6; x += 8) {
    treePositions.push([x + (rng() - 0.5) * 3, layout.fieldArea.maxZ + 8 + rng() * 8]);
    treePositions.push([x + (rng() - 0.5) * 3, -50 - rng() * 20]);
  }
  for (let z = -44; z <= layout.fieldArea.maxZ + 4; z += 9) {
    treePositions.push([Math.min(layout.fieldArea.minX - 10, -84) - rng() * 10, z + (rng() - 0.5) * 4]);
    treePositions.push([Math.max(layout.fieldArea.maxX + 12, 84) + rng() * 10, z + (rng() - 0.5) * 4]);
  }
  const trees = treePositions.filter(([x, z]) => keep(x, z));

  const trunks = new THREE.InstancedMesh(assets.treeTrunk, assets.trunk, trees.length);
  trunks.name = 'tree-trunks';
  trunks.castShadow = true;
  const crowns = new THREE.InstancedMesh(assets.treeCrown, assets.leaves, trees.length);
  crowns.name = 'tree-crowns';
  crowns.castShadow = true;
  crowns.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  trees.forEach(([x, z], index) => {
    const base = groundHeight(x, z);
    const trunkHeight = 3 + rng() * 2.4;
    dummy.position.set(x, base + trunkHeight / 2, z);
    dummy.rotation.set(0, rng() * Math.PI, 0);
    dummy.scale.set(0.9 + rng() * 0.4, trunkHeight, 0.9 + rng() * 0.4);
    dummy.updateMatrix();
    trunks.setMatrixAt(index, dummy.matrix);

    const crownSize = 1.7 + rng() * 1.1;
    dummy.position.set(x, base + trunkHeight + crownSize * 0.5, z);
    dummy.rotation.set(0, rng() * Math.PI, 0);
    dummy.scale.set(crownSize, crownSize * (1.2 + rng() * 0.5), crownSize);
    dummy.updateMatrix();
    crowns.setMatrixAt(index, dummy.matrix);
    color.setHSL(0.26 + rng() * 0.07, 0.32 + rng() * 0.16, 0.28 + rng() * 0.12);
    crowns.setColorAt(index, color);
  });
  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
  group.add(trunks, crowns);

  // Bushes in the outer belt: never on a field, lane or yard.
  const bushPositions: Position[] = [];
  for (let x = -limit + 8; x <= limit - 8; x += 7) {
    bushPositions.push([x + rng() * 3, layout.fieldArea.maxZ + 7 + rng() * 5]);
    bushPositions.push([x + rng() * 3, -48 - rng() * 8]);
  }
  const bushesData = bushPositions.filter(([x, z]) => keep(x, z));
  const bushes = new THREE.InstancedMesh(assets.treeCrown, assets.leaves, bushesData.length);
  bushes.name = 'roadside-bushes';
  bushes.castShadow = true;
  bushesData.forEach(([x, z], index) => {
    const size = 0.6 + rng() * 0.7;
    dummy.position.set(x, groundHeight(x, z) + size * 0.55, z);
    dummy.rotation.set(0, rng() * Math.PI, 0);
    dummy.scale.set(size * 1.3, size, size);
    dummy.updateMatrix();
    bushes.setMatrixAt(index, dummy.matrix);
    color.setHSL(0.25 + rng() * 0.08, 0.35, 0.3 + rng() * 0.12);
    bushes.setColorAt(index, color);
  });
  bushes.instanceMatrix.needsUpdate = true;
  if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true;
  group.add(bushes);

  // Lightweight ground cover, instanced in a single draw call.
  const capacity = Math.round(800 * Math.min(2, Math.max(0, density)));
  const tufts = new THREE.InstancedMesh(assets.grassTuft, assets.grass, capacity);
  tufts.name = 'grass-tufts';
  let count = 0;
  let attempts = 0;
  while (count < capacity && attempts < capacity * 12) {
    attempts += 1;
    const x = (rng() * 2 - 1) * limit;
    const z = (rng() * 2 - 1) * limit;
    if (!keep(x, z)) continue;
    const size = 0.3 + rng() * 0.5;
    dummy.position.set(x, groundHeight(x, z) + size / 2, z);
    dummy.rotation.set(0, rng() * Math.PI, (rng() - 0.5) * 0.25);
    dummy.scale.set(0.7 + rng() * 0.6, size, 0.7 + rng() * 0.6);
    dummy.updateMatrix();
    tufts.setMatrixAt(count, dummy.matrix);
    color.setHSL(0.23 + rng() * 0.08, 0.35 + rng() * 0.15, 0.32 + rng() * 0.14);
    tufts.setColorAt(count, color);
    count += 1;
  }
  tufts.count = count;
  tufts.instanceMatrix.needsUpdate = true;
  if (tufts.instanceColor) tufts.instanceColor.needsUpdate = true;
  group.add(tufts);

  return {
    object: group,
    dispose() {
      group.removeFromParent();
      // Geometry and materials are owned by WorldAssets.
    },
  };
}
