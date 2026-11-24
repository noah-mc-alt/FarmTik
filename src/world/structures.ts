/** Farm structures: barn, silos, bunker silo, greenhouse, fences and a turning windmill. */
import * as THREE from 'three';
import type { WorldAssets } from './assets';
import type { WorldLayout } from './types';

export interface Structures {
  object: THREE.Group;
  /** Rotated a little on every world update. */
  update(dt: number): void;
  dispose(): void;
}

const dummy = new THREE.Object3D();

function box(
  parent: THREE.Object3D,
  assets: WorldAssets,
  material: THREE.Material,
  position: [number, number, number],
  scale: [number, number, number],
  name: string,
): THREE.Mesh {
  const mesh = new THREE.Mesh(assets.unitBox, material);
  mesh.position.set(...position);
  mesh.scale.set(...scale);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export function createStructures(
  assets: WorldAssets,
  layout: WorldLayout,
  groundHeight: (x: number, z: number) => number,
): Structures {
  const group = new THREE.Group();
  group.name = 'world-structures';
  const { x: cx, z: cz } = layout.yard;

  // Barn with a gable roof, doors and windows.
  const barn = new THREE.Group();
  barn.name = 'barn';
  barn.position.set(cx - 16, groundHeight(cx - 16, cz + 2), cz + 2);
  box(barn, assets, assets.wood, [0, 3, 0], [14, 6, 10], 'barn-body');
  const roofLeft = box(barn, assets, assets.roof, [-3.5, 6.9, 0], [8.2, 0.5, 11], 'barn-roof-left');
  roofLeft.rotation.z = Math.PI / 6;
  const roofRight = box(barn, assets, assets.roof, [3.5, 6.9, 0], [8.2, 0.5, 11], 'barn-roof-right');
  roofRight.rotation.z = -Math.PI / 6;
  box(barn, assets, assets.woodDark, [0, 2, 5.06], [4, 4, 0.18], 'barn-door');
  box(barn, assets, assets.woodDark, [0, 4.15, 5.06], [4.2, 0.2, 0.22], 'barn-lintel');
  box(barn, assets, assets.silo, [-4.5, 4, 5.06], [1.4, 1.4, 0.16], 'barn-window-left');
  box(barn, assets, assets.silo, [4.5, 4, 5.06], [1.4, 1.4, 0.16], 'barn-window-right');
  group.add(barn);

  // Two tall silos with conical caps.
  const siloPositions: Array<[number, string]> = [
    [cx - 4, 'silo-west'],
    [cx + 1.5, 'silo-east'],
  ];
  for (const [sx, name] of siloPositions) {
    const silo = new THREE.Group();
    silo.name = name;
    silo.position.set(sx, groundHeight(sx, cz - 5), cz - 5);
    const body = new THREE.Mesh(assets.siloBody, assets.silo);
    body.scale.set(2, 10, 2);
    body.position.y = 5;
    body.castShadow = true;
    body.receiveShadow = true;
    silo.add(body);
    const cap = new THREE.Mesh(assets.siloRoof, assets.roof);
    cap.scale.set(2.2, 2, 2.2);
    cap.position.y = 11;
    cap.castShadow = true;
    silo.add(cap);
    group.add(silo);
  }

  // Bunker silo: concrete retaining walls with a domed silage heap.
  const bunker = new THREE.Group();
  bunker.name = 'bunker-silo';
  const bx = cx + 9;
  const bz = cz - 5;
  bunker.position.set(bx, groundHeight(bx, bz), bz);
  box(bunker, assets, assets.road, [0, 1.1, -3.2], [15, 2.2, 0.5], 'bunker-wall-back');
  box(bunker, assets, assets.road, [0, 1.1, 3.2], [15, 2.2, 0.5], 'bunker-wall-front');
  box(bunker, assets, assets.road, [-7.4, 1.1, 0], [0.5, 2.2, 6.4], 'bunker-wall-west');
  box(bunker, assets, assets.road, [7.4, 1.1, 0], [0.5, 2.2, 6.4], 'bunker-wall-east');
  const heap = new THREE.Mesh(assets.siloRoof, assets.silage);
  heap.scale.set(7.2, 2.4, 3);
  heap.rotation.z = Math.PI / 2;
  heap.position.set(0, 3.1, 0);
  heap.castShadow = true;
  bunker.add(heap);
  group.add(bunker);

  // Glass greenhouse with a visible crop grid inside.
  const greenhouse = new THREE.Group();
  greenhouse.name = 'greenhouse';
  const gx = cx + 15;
  const gz = cz + 3;
  greenhouse.position.set(gx, groundHeight(gx, gz), gz);
  box(greenhouse, assets, assets.metal, [0, 0.1, 0], [17, 0.2, 11], 'greenhouse-floor');
  for (const side of [-1, 1]) {
    box(greenhouse, assets, assets.glass, [0, 2.4, side * 5.5], [16, 4.6, 0.12], `greenhouse-wall-${side}`);
    const roof = box(greenhouse, assets, assets.glass, [side * 4.2, 5.1, 0], [9.2, 0.12, 11], `greenhouse-roof-${side}`);
    roof.rotation.z = side * 0.38;
  }
  for (const side of [-1, 1]) {
    box(greenhouse, assets, assets.glass, [side * 8, 2.4, 0], [0.12, 4.6, 11], `greenhouse-end-${side}`);
  }
  const greenhousePlants = new THREE.InstancedMesh(assets.stalk, assets.grass, 48);
  greenhousePlants.name = 'greenhouse-plants';
  let plantIndex = 0;
  for (let row = 0; row < 4; row += 1) {
    for (let column = 0; column < 12; column += 1) {
      dummy.position.set(-6.5 + column * 1.18, 0.9, -3.6 + row * 2.4);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(2.4, 1.8, 2.4);
      dummy.updateMatrix();
      greenhousePlants.setMatrixAt(plantIndex, dummy.matrix);
      plantIndex += 1;
    }
  }
  greenhousePlants.count = plantIndex;
  greenhousePlants.instanceMatrix.needsUpdate = true;
  greenhousePlants.castShadow = true;
  greenhouse.add(greenhousePlants);
  group.add(greenhouse);

  // Fence posts and rails around the yard, with an opening at the entrance.
  const postPositions: Array<[number, number]> = [];
  for (let x = -21; x <= 21; x += 3) {
    if (Math.abs(x) > 3.5) postPositions.push([cx + x, cz + 12.5]);
  }
  for (let z = cz - 11; z <= cz + 11; z += 3) {
    postPositions.push([cx - 22.5, z]);
    postPositions.push([cx + 22.5, z]);
  }
  const posts = new THREE.InstancedMesh(assets.unitBox, assets.woodDark, postPositions.length);
  posts.name = 'yard-fence-posts';
  posts.castShadow = true;
  for (let i = 0; i < postPositions.length; i += 1) {
    const [px, pz] = postPositions[i];
    dummy.position.set(px, groundHeight(px, pz) + 0.75, pz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(0.22, 1.5, 0.22);
    dummy.updateMatrix();
    posts.setMatrixAt(i, dummy.matrix);
  }
  posts.instanceMatrix.needsUpdate = true;
  group.add(posts);

  const railSegments: Array<[number, number, number, number]> = [];
  for (let x = -21; x < 21; x += 3) {
    if (Math.abs(x + 1.5) > 4) railSegments.push([cx + x, cx + x + 3, cz + 12.5, cz + 12.5]);
  }
  for (let z = cz - 11; z < cz + 11; z += 3) {
    railSegments.push([cx - 22.5, cx - 22.5, z, z + 3]);
    railSegments.push([cx + 22.5, cx + 22.5, z, z + 3]);
  }
  const rails = new THREE.InstancedMesh(assets.unitBox, assets.wood, railSegments.length * 2);
  rails.name = 'yard-fence-rails';
  let railIndex = 0;
  for (const [x1, x2, z1, z2] of railSegments) {
    const mx = (x1 + x2) / 2;
    const mz = (z1 + z2) / 2;
    const length = Math.hypot(x2 - x1, z2 - z1);
    for (const height of [0.55, 1.15]) {
      dummy.position.set(mx, groundHeight(mx, mz) + height, mz);
      dummy.rotation.set(0, Math.atan2(z2 - z1, x2 - x1), 0);
      dummy.scale.set(length, 0.12, 0.1);
      dummy.updateMatrix();
      rails.setMatrixAt(railIndex, dummy.matrix);
      railIndex += 1;
    }
  }
  rails.count = railIndex;
  rails.instanceMatrix.needsUpdate = true;
  group.add(rails);

  // Windmill: the blade group rotates slowly; the tower is static.
  const windmill = new THREE.Group();
  windmill.name = 'windmill';
  const wx = cx - 29;
  const wz = cz - 9;
  windmill.position.set(wx, groundHeight(wx, wz), wz);
  const tower = new THREE.Mesh(assets.siloBody, assets.wood);
  tower.scale.set(1.6, 9, 1.6);
  tower.position.y = 4.5;
  tower.castShadow = true;
  windmill.add(tower);
  const cap = new THREE.Mesh(assets.siloRoof, assets.roof);
  cap.scale.set(1.9, 2, 1.9);
  cap.position.y = 10;
  windmill.add(cap);
  const blades = new THREE.Group();
  blades.name = 'windmill-blades';
  blades.position.set(0, 9.4, 1.6);
  for (let i = 0; i < 4; i += 1) {
    const blade = box(blades, assets, assets.woodDark, [0, 2.1, 0], [0.45, 4.2, 0.16], `blade-${i}`);
    blade.rotation.z = 0;
    const arm = new THREE.Group();
    arm.rotation.z = (i * Math.PI) / 2;
    arm.add(blade);
    blades.add(arm);
  }
  windmill.add(blades);
  group.add(windmill);

  return {
    object: group,
    update(dt: number) {
      blades.rotation.z -= dt * 0.35;
    },
    dispose() {
      group.removeFromParent();
      // All geometry and materials are shared through WorldAssets.
    },
  };
}
