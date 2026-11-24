/** Farm structures: the enlarged yard, its road grid, buildings and gable roofs. */
import * as THREE from 'three';
import type { WorldAssets } from './assets';
import { DEFAULT_YARD_PLAN } from './types';
import type { YardFootprint, WorldLayout } from './types';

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

function footprint(id: string): YardFootprint {
  const found = DEFAULT_YARD_PLAN.footprints.find((entry) => entry.id === id);
  if (!found) throw new Error(`missing yard footprint ${id}`);
  return found;
}

interface GableRoofOptions {
  /** Local x/z centre of the building (usually 0,0). */
  x?: number;
  z?: number;
  /** Height of the wall top / roof eave. */
  eaveY: number;
  width: number;
  depth: number;
  material: THREE.Material;
  gableMaterial: THREE.Material;
}

/**
 * A real gable: the left panel rises toward +X, the right toward -X, both
 * gable ends are filled triangles, and the ridge sits above the eaves.
 * The same invariants are baked into the Blender GLB by gable_roof().
 */
function gableRoof(
  parent: THREE.Object3D,
  assets: WorldAssets,
  name: string,
  options: GableRoofOptions,
  registry: THREE.BufferGeometry[],
): void {
  const { x = 0, z = 0, eaveY, width, depth, material, gableMaterial } = options;
  const half = width / 2;
  const rise = width * DEFAULT_YARD_PLAN.roof.ridgeRiseRatio;
  const overhang = DEFAULT_YARD_PLAN.roof.eaveOverhang;
  const slope = Math.atan2(rise, half);
  const panel = Math.hypot(half, rise) + overhang;
  const cover = depth + overhang * 2;

  const left = box(parent, assets, material, [x - half / 2, eaveY + rise / 2, z],
    [panel, 0.4, cover], `${name}-roof-left`);
  // Three.js Z rotation lifts local +X: the left panel's inner edge is +X.
  left.rotation.z = slope;
  const right = box(parent, assets, material, [x + half / 2, eaveY + rise / 2, z],
    [panel, 0.4, cover], `${name}-roof-right`);
  right.rotation.z = -slope;

  const triangle = new THREE.BufferGeometry();
  triangle.setAttribute('position', new THREE.Float32BufferAttribute([
    -half, eaveY, 0, half, eaveY, 0, 0, eaveY + rise, 0,
  ], 3));
  triangle.computeVertexNormals();
  for (const [side, offset] of [['front', 1], ['back', -1]] as const) {
    const gable = new THREE.Mesh(triangle, gableMaterial);
    gable.name = `${name}-roof-gable-${side}`;
    gable.position.set(x, 0, z + offset * (depth / 2 + overhang * 0.5));
    gable.castShadow = true;
    gable.receiveShadow = true;
    parent.add(gable);
  }

  box(parent, assets, assets.metal, [x, eaveY + rise + 0.1, z],
    [0.55, 0.3, cover + 0.3], `${name}-roof-ridge`);
  for (const side of [-1, 1]) {
    box(parent, assets, assets.metal, [x + side * half, eaveY - 0.05, z],
      [0.32, 0.28, cover], `${name}-roof-eave-${side}`);
  }
  // Keep the shared triangle geometry alive for this group's teardown.
  registry.push(triangle);
}

function roadSegment(
  parent: THREE.Object3D,
  assets: WorldAssets,
  name: string,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  width: number,
  groundHeight: (x: number, z: number) => number,
): void {
  const mx = (x1 + x2) / 2;
  const mz = (z1 + z2) / 2;
  const length = Math.hypot(x2 - x1, z2 - z1);
  const road = box(parent, assets, assets.road, [mx, groundHeight(mx, mz) + 0.05, mz],
    [length, 0.06, width], name);
  road.rotation.y = Math.atan2(-(z2 - z1), x2 - x1);
  road.castShadow = false;
}

export function createStructures(
  assets: WorldAssets,
  layout: WorldLayout,
  groundHeight: (x: number, z: number) => number,
): Structures {
  const group = new THREE.Group();
  group.name = 'world-structures';
  const roofGeometries: THREE.BufferGeometry[] = [];
  const gableMaterial = new THREE.MeshStandardMaterial({
    color: assets.wood.color.getHex(), roughness: 0.9, side: THREE.DoubleSide,
  });
  const glassGable = new THREE.MeshStandardMaterial({
    color: assets.glass.color.getHex(), roughness: 0.2, transparent: true,
    opacity: 0.32, side: THREE.DoubleSide, depthWrite: false,
  });

  const place = (id: string, name: string): THREE.Group => {
    const spot = footprint(id);
    const node = new THREE.Group();
    node.name = name;
    node.position.set(spot.x, groundHeight(spot.x, spot.z), spot.z);
    group.add(node);
    return node;
  };

  // Gravel apron and the connected road grid: cross road plus four driveways.
  const { x: ax, z: az, width: aw, depth: ad } = layout.yard;
  box(group, assets, assets.gravel, [ax, groundHeight(ax, az) + 0.01, az],
    [aw, 0.04, ad], 'yard-apron').castShadow = false;
  const plan = DEFAULT_YARD_PLAN;
  roadSegment(group, assets, 'yard-cross-road', plan.crossRoadFromX, plan.crossRoadZ,
    plan.crossRoadToX, plan.crossRoadZ, plan.roadWidth, groundHeight);
  for (const sx of plan.spurX) {
    roadSegment(group, assets, `yard-spur-${sx}`, sx, plan.spurFromZ,
      sx, plan.spurToZ, plan.roadWidth, groundHeight);
  }

  // Hofhaus with a correctly oriented gable, door and windows.
  const house = place('house', 'farmhouse');
  box(house, assets, assets.concrete, [0, 0.3, 0], [10.6, 0.6, 9.6], 'house-foundation');
  box(house, assets, assets.wood, [0, 3.8, 0], [10, 6.4, 9], 'house-body');
  gableRoof(house, assets, 'house', {
    eaveY: 7, width: 10.8, depth: 9.8, material: assets.roof, gableMaterial,
  }, roofGeometries);
  box(house, assets, assets.woodDark, [0, 1.6, 4.58], [2.1, 3.2, 0.16], 'house-door');
  for (const side of [-1, 1]) {
    box(house, assets, assets.glass, [side * 3.2, 4.2, 4.58], [1.8, 1.6, 0.12], `house-window-${side}`);
  }

  // Kuhstall: an open shed under its own gable roof.
  const cowBarn = place('cowBarn', 'cow-barn');
  box(cowBarn, assets, assets.concrete, [0, 0.16, 0], [16, 0.32, 11], 'cowbarn-floor');
  for (const px of [-7, -3.5, 0, 3.5, 7]) {
    for (const pz of [-5, 5]) {
      box(cowBarn, assets, assets.woodDark, [px, 2.6, pz], [0.36, 4.8, 0.36], `cowbarn-post-${px}-${pz}`);
    }
  }
  gableRoof(cowBarn, assets, 'cowbarn', {
    eaveY: 5, width: 16, depth: 11, material: assets.roof, gableMaterial,
  }, roofGeometries);
  box(cowBarn, assets, assets.woodDark, [0, 0.8, -3.8], [15, 0.7, 1], 'cowbarn-trough');

  // Scheune, the large barn with the inspected roof contract.
  const barn = place('barn', 'barn');
  box(barn, assets, assets.concrete, [0, 0.3, 0], [17.4, 0.6, 12.4], 'barn-foundation');
  box(barn, assets, assets.wood, [0, 3.3, 0], [17, 6, 12], 'barn-body');
  gableRoof(barn, assets, 'barn', {
    eaveY: 6.3, width: 17, depth: 12, material: assets.roof, gableMaterial,
  }, roofGeometries);
  box(barn, assets, assets.woodDark, [0, 2.3, 6.08], [4.6, 4.6, 0.18], 'barn-door');
  box(barn, assets, assets.woodDark, [0, 4.75, 6.08], [4.9, 0.22, 0.22], 'barn-lintel');
  for (const side of [-1, 1]) {
    box(barn, assets, assets.glass, [side * 5.6, 4, 6.08], [1.6, 1.6, 0.12], `barn-window-${side}`);
  }

  // Two tall silos in their own zone, well east of the barn.
  for (const [id, name] of [['siloWest', 'silo-west'], ['siloEast', 'silo-east']] as const) {
    const silo = place(id, name);
    const body = new THREE.Mesh(assets.siloBody, assets.silo);
    body.scale.set(2.5, 10, 2.5);
    body.position.y = 5;
    body.castShadow = true;
    body.receiveShadow = true;
    silo.add(body);
    const cap = new THREE.Mesh(assets.siloRoof, assets.roof);
    cap.scale.set(2.7, 2, 2.7);
    cap.position.y = 11;
    cap.castShadow = true;
    silo.add(cap);
  }

  // Bunkersilo with concrete walls and a visible silage heap.
  const bunker = place('bunker', 'bunker-silo');
  for (const side of [-1, 1]) {
    box(bunker, assets, assets.concrete, [0, 1.1, side * 4.25], [16, 2.2, 0.5], `bunker-wall-${side}`);
    box(bunker, assets, assets.concrete, [side * 7.75, 1.1, 0], [0.5, 2.2, 8.5], `bunker-wall-side-${side}`);
  }
  const heap = new THREE.Mesh(assets.siloRoof, assets.silage);
  heap.scale.set(7.6, 2.4, 3.6);
  heap.rotation.z = Math.PI / 2;
  heap.position.y = 3.1;
  heap.castShadow = true;
  bunker.add(heap);

  // Glass greenhouse with a real (glass) gable and a crop grid inside.
  const greenhouse = place('greenhouse', 'greenhouse');
  box(greenhouse, assets, assets.metal, [0, 0.1, 0], [11, 0.2, 10], 'greenhouse-floor');
  for (const side of [-1, 1]) {
    box(greenhouse, assets, assets.glass, [0, 2.4, side * 5], [10.8, 4.6, 0.12], `greenhouse-wall-${side}`);
    box(greenhouse, assets, assets.glass, [side * 5.5, 2.4, 0], [0.12, 4.6, 10], `greenhouse-end-${side}`);
  }
  gableRoof(greenhouse, assets, 'greenhouse', {
    eaveY: 4.7, width: 11, depth: 10, material: assets.glass, gableMaterial: glassGable,
  }, roofGeometries);
  const plants = new THREE.InstancedMesh(assets.stalk, assets.grass, 40);
  plants.name = 'greenhouse-plants';
  let plantIndex = 0;
  for (let row = 0; row < 4; row += 1) {
    for (let column = 0; column < 10; column += 1) {
      dummy.position.set(-4.5 + column, 0.9, -3.6 + row * 2.4);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(2.4, 1.8, 2.4);
      dummy.updateMatrix();
      plants.setMatrixAt(plantIndex, dummy.matrix);
      plantIndex += 1;
    }
  }
  plants.count = plantIndex;
  plants.instanceMatrix.needsUpdate = true;
  plants.castShadow = true;
  greenhouse.add(plants);

  // Windmill: only the blade group rotates.
  const windmill = place('windmill', 'windmill');
  const tower = new THREE.Mesh(assets.siloBody, assets.wood);
  tower.scale.set(1.8, 9, 1.8);
  tower.position.y = 4.5;
  tower.castShadow = true;
  windmill.add(tower);
  const cap = new THREE.Mesh(assets.siloRoof, assets.roof);
  cap.scale.set(2.1, 2, 2.1);
  cap.position.y = 10;
  windmill.add(cap);
  const blades = new THREE.Group();
  blades.name = 'windmill-blades';
  blades.position.set(0, 9.4, 1.8);
  for (let i = 0; i < 4; i += 1) {
    const arm = new THREE.Group();
    arm.rotation.z = (i * Math.PI) / 2;
    const blade = box(arm, assets, assets.woodDark, [0, 2.1, 0], [0.45, 4.2, 0.16], `blade-${i}`);
    blade.rotation.z = 0;
    blades.add(arm);
  }
  windmill.add(blades);

  // Parked yard equipment at its own spots, not on top of the buildings.
  for (const [id, name, color] of [
    ['yardTractor', 'yard-tractor', assets.machineYellow],
    ['chopper', 'chopper', assets.roof],
    ['hauler', 'hauler', assets.machineYellow],
  ] as const) {
    const spec = footprint(id);
    const vehicle = place(id, name);
    box(vehicle, assets, color, [0, 1.2, 0], [spec.width * 0.75, 1.8, spec.depth * 0.8], `${name}-body`);
    box(vehicle, assets, assets.glass, [0, 2.3, -0.8], [spec.width * 0.5, 1, 1.2], `${name}-cabin`);
    for (const side of [-1, 1]) {
      const wheel = new THREE.Mesh(assets.siloBody, assets.woodDark);
      wheel.name = `${name}-wheel-${side}`;
      wheel.rotation.x = Math.PI / 2;
      wheel.scale.set(0.45, 0.3, 0.45);
      wheel.position.set(side * spec.width * 0.35, 0.45, 1.2);
      vehicle.add(wheel);
    }
  }

  // Hay bales and two reserved pads for later expansion silos.
  const hay = footprint('hayBales');
  for (let i = 0; i < 3; i += 1) {
    const bale = place('hayBales', `hay-bale-${i}`);
    bale.position.x = hay.x + (i - 1) * 2;
    const roll = new THREE.Mesh(assets.bale, assets.silage);
    roll.rotation.z = Math.PI / 2;
    roll.position.y = 0.5;
    roll.castShadow = true;
    bale.add(roll);
  }
  for (const [id, name] of [['expansionSilo1', 'expansion-pad-1'], ['expansionSilo2', 'expansion-pad-2']] as const) {
    const pad = place(id, name);
    box(pad, assets, assets.concrete, [0, 0.12, 0], [5.4, 0.24, 5.4], `${name}-slab`).castShadow = false;
  }

  // Orchard row inside the declared zone, clear of the Hofhaus footprint.
  const orchard = plan.orchardPlant;
  for (let z = orchard.fromZ; z <= orchard.toZ; z += 4) {
    const tree = new THREE.Group();
    tree.name = `orchard-tree-${z}`;
    tree.position.set(orchard.x, groundHeight(orchard.x, z), z);
    const trunk = new THREE.Mesh(assets.treeTrunk, assets.trunk);
    trunk.scale.set(orchard.radius * 0.25, 2.2, orchard.radius * 0.25);
    trunk.position.y = 1.1;
    trunk.castShadow = true;
    tree.add(trunk);
    const crown = new THREE.Mesh(assets.treeCrown, assets.leaves);
    crown.scale.set(orchard.radius, orchard.radius * 1.2, orchard.radius);
    crown.position.y = 3.2;
    crown.castShadow = true;
    tree.add(crown);
    group.add(tree);
  }

  // Perimeter fence: one entrance gap on the main road, one gap at the east
  // reserve silo. Buildings and the greenhouse stay inside the enclosure.
  const postPositions: Array<[number, number]> = [];
  const railSegments: Array<[number, number, number, number]> = [];
  const addFence = (x1: number, z1: number, x2: number, z2: number): void => {
    const length = Math.hypot(x2 - x1, z2 - z1);
    const steps = Math.max(1, Math.round(length / 3));
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      postPositions.push([x1 + (x2 - x1) * t, z1 + (z2 - z1) * t]);
    }
    for (let i = 0; i < steps; i += 1) {
      const t1 = i / steps;
      const t2 = (i + 1) / steps;
      railSegments.push([
        x1 + (x2 - x1) * t1, x1 + (x2 - x1) * t2,
        z1 + (z2 - z1) * t1, z1 + (z2 - z1) * t2,
      ]);
    }
  };
  const { minX, maxX, minZ, maxZ } = plan.bounds;
  addFence(minX, maxZ, 56, maxZ);
  addFence(66, maxZ, maxX, maxZ);
  addFence(minX, minZ, minX, maxZ);
  addFence(maxX, minZ, maxX, -21);
  addFence(maxX, -11, maxX, maxZ);
  addFence(minX, minZ, maxX, minZ);

  const posts = new THREE.InstancedMesh(assets.unitBox, assets.woodDark, postPositions.length);
  posts.name = 'yard-fence-posts';
  posts.castShadow = true;
  postPositions.forEach(([px, pz], i) => {
    dummy.position.set(px, groundHeight(px, pz) + 0.75, pz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(0.22, 1.5, 0.22);
    dummy.updateMatrix();
    posts.setMatrixAt(i, dummy.matrix);
  });
  posts.instanceMatrix.needsUpdate = true;
  group.add(posts);

  const rails = new THREE.InstancedMesh(assets.unitBox, assets.wood, railSegments.length * 2);
  rails.name = 'yard-fence-rails';
  let railIndex = 0;
  for (const [x1, x2, z1, z2] of railSegments) {
    const mx = (x1 + x2) / 2;
    const mz = (z1 + z2) / 2;
    const length = Math.hypot(x2 - x1, z2 - z1);
    for (const height of [0.55, 1.15]) {
      dummy.position.set(mx, groundHeight(mx, mz) + height, mz);
      dummy.rotation.set(0, Math.atan2(-(z2 - z1), x2 - x1), 0);
      dummy.scale.set(length, 0.12, 0.1);
      dummy.updateMatrix();
      rails.setMatrixAt(railIndex, dummy.matrix);
      railIndex += 1;
    }
  }
  rails.count = railIndex;
  rails.instanceMatrix.needsUpdate = true;
  group.add(rails);

  return {
    object: group,
    update(dt: number) {
      blades.rotation.z -= dt * 0.35;
    },
    dispose() {
      group.removeFromParent();
      for (const geometry of roofGeometries.splice(0)) geometry.dispose();
      gableMaterial.dispose();
      glassGable.dispose();
    },
  };
}
