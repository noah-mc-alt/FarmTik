/** Procedural ground: gentle height field, vertex-coloured grass, flat farmyard and roads. */
import * as THREE from 'three';
import type { WorldAssets } from './assets';
import { noise2D } from './random';
import type { WorldLayout } from './types';

export interface Terrain {
  object: THREE.Group;
  /** Same height function used for the mesh; safe for prop/machine placement. */
  groundHeight(x: number, z: number): number;
  dispose(): void;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function createGroundHeight(layout: WorldLayout): (x: number, z: number) => number {
  const { yard, mainRoadZ, roadWidth } = layout;
  return (x: number, z: number): number => {
    const yardDistance = Math.hypot((x - yard.x) / (yard.width / 2), (z - yard.z) / (yard.depth / 2));
    const yardFlatten = clamp01((yardDistance - 0.85) / 0.55);
    const insideFields = x > layout.fieldArea.minX - 2 && x < layout.fieldArea.maxX + 2
      && z > layout.fieldArea.minZ - 2 && z < layout.fieldArea.maxZ + 2;
    const roadDistance = (Math.abs(z - mainRoadZ) - roadWidth / 2) / 4;
    const spurDistance = (Math.abs(x) - roadWidth / 2) / 3;
    const spurZ = z < mainRoadZ && z > mainRoadZ - 14;
    const roadFlatten = spurZ ? clamp01(Math.min(roadDistance, spurDistance)) : clamp01(roadDistance);
    const flatten = insideFields ? 0 : Math.min(yardFlatten, roadFlatten);
    const rolling = 0.22 * Math.sin(x * 0.045) * Math.cos(z * 0.05)
      + 0.1 * Math.sin((x + z) * 0.08)
      + 0.06 * noise2D(x * 0.2, z * 0.2);
    return rolling * flatten;
  };
}

export function createTerrain(assets: WorldAssets, layout: WorldLayout): Terrain {
  const group = new THREE.Group();
  group.name = 'world-terrain';
  const groundHeight = createGroundHeight(layout);
  const size = layout.terrainSize;
  const segments = 128;

  const geometry = new THREE.PlaneGeometry(size, size, segments, segments);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.getAttribute('position') as THREE.BufferAttribute;
  const colors = new Float32Array(positions.count * 3);
  const grass = new THREE.Color(0x648744);
  const grassAlt = new THREE.Color(0x7b9550);
  const yardColor = new THREE.Color(0x9d8b6c);
  const roadColor = new THREE.Color(0x9d978a);
  const color = new THREE.Color();

  for (let i = 0; i < positions.count; i += 1) {
    const x = positions.getX(i);
    const z = positions.getZ(i);
    positions.setY(i, groundHeight(x, z));
    const variation = (noise2D(x * 0.11, z * 0.11) + 1) * 0.5;
    color.copy(grass).lerp(grassAlt, variation * 0.7);
    const yardDistance = Math.hypot((x - layout.yard.x) / (layout.yard.width / 2), (z - layout.yard.z) / (layout.yard.depth / 2));
    if (yardDistance < 1.05) color.lerp(yardColor, 0.85 - yardDistance * 0.3);
    if (Math.abs(z - layout.mainRoadZ) < layout.roadWidth / 2 + 0.6) {
      color.lerp(roadColor, 0.9);
    } else if (Math.abs(x) < layout.roadWidth / 2 + 0.6 && z < layout.mainRoadZ && z > layout.mainRoadZ - 14) {
      color.lerp(roadColor, 0.9);
    }
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  positions.needsUpdate = true;
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  const ground = new THREE.Mesh(geometry, material);
  ground.name = 'ground';
  ground.receiveShadow = true;
  group.add(ground);

  const mainRoad = new THREE.Mesh(assets.unitBox, assets.road);
  mainRoad.name = 'main-road';
  mainRoad.position.set(0, 0.045, layout.mainRoadZ);
  mainRoad.scale.set(size - 8, 0.09, layout.roadWidth);
  mainRoad.receiveShadow = true;
  group.add(mainRoad);

  const entrance = new THREE.Mesh(assets.unitBox, assets.road);
  entrance.name = 'yard-entrance';
  entrance.position.set(0, 0.045, layout.mainRoadZ - 7);
  entrance.scale.set(layout.roadWidth, 0.09, 14);
  entrance.receiveShadow = true;
  group.add(entrance);

  return {
    object: group,
    groundHeight,
    dispose() {
      group.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
