/**
 * Boss-owned "video look": video-matched textures plus the tidy farmyard.
 * Buildings, animals and machines come from a Blender-exported GLB when it is
 * ready; procedural props stay visible until then as a graceful fallback.
 */
import * as THREE from 'three';
import type { FieldSnapshot, GameSnapshot, Vec3 } from '../types';
import type { FarmModels } from './blenderModels';
import { fieldSignature, insideAnyField } from './fieldClearance';
import { DEFAULT_FIELD_LANES, DEFAULT_YARD_PLAN } from '../world/types';
import {
  cowTexture,
  cropTexture,
  grassTexture,
  roadTexture,
  roofTexture,
  siloTexture,
  soilTexture,
  wallTexture,
  yardTexture,
} from './videoTextures';

export interface WorldMarker {
  id: string;
  label: string;
  position: Vec3;
}

export interface VideoLook {
  update(snapshot: GameSnapshot, dtSeconds: number): void;
  markers(snapshot: GameSnapshot, names?: ReadonlyMap<string, string>): WorldMarker[];
  dispose(): void;
}

const TEXTURE_COLORS: Record<number, 'road' | 'roof' | 'silo' | 'wall' | 'soil'> = {
  0x9b9689: 'road',
  0x8c3f31: 'roof',
  0xb9c0c4: 'silo',
  0x9a6b42: 'wall',
  0x5d4630: 'soil',
  0x6b543a: 'soil',
  0x4a3524: 'soil',
};

/**
 * Visible yard placement, derived from the single shared yard plan. The same
 * metres drive the procedural fallback, the Blender models and the QA tests.
 */
const plan = DEFAULT_YARD_PLAN;
const footprint = (id: string): { x: number; z: number } => {
  const entry = plan.footprints.find((item) => item.id === id);
  if (!entry) throw new Error(`Yard footprint ${id} fehlt`);
  return { x: entry.x, z: entry.z };
};
const YARD = {
  apron: {
    x: (plan.bounds.minX + plan.bounds.maxX) / 2,
    z: (plan.bounds.minZ + plan.bounds.maxZ) / 2,
    width: plan.bounds.maxX - plan.bounds.minX,
    depth: plan.bounds.maxZ - plan.bounds.minZ,
  },
  house: footprint('house'),
  barn: footprint('barn'),
  cowBarn: footprint('cowBarn'),
  silos: [footprint('siloWest'), footprint('siloEast')],
  bunker: footprint('bunker'),
  windmill: footprint('windmill'),
  truck: footprint('yardTractor'),
  chopper: footprint('chopper'),
  hauler: footprint('hauler'),
  cows: Array.from({ length: 4 }, (_, index) => ({
    x: plan.pasture.minX + 3 + index * 3,
    z: (plan.pasture.minZ + plan.pasture.maxZ) / 2,
  })),
  hay: [-2, 0, 2].map((offset) => ({
    x: footprint('hayBales').x + offset,
    z: footprint('hayBales').z,
  })),
  flowers: [
    { x: footprint('house').x + 7, z: footprint('house').z + 6 },
    { x: footprint('house').x + 3, z: footprint('house').z - 7 },
    { x: footprint('cowBarn').x + 11, z: footprint('cowBarn').z + 8 },
    { x: footprint('barn').x - 11, z: footprint('barn').z + 8 },
  ],
};

function box(
  parent: THREE.Object3D,
  material: THREE.Material,
  position: [number, number, number],
  scale: [number, number, number],
  geometry: THREE.BoxGeometry,
  castShadow = true
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  mesh.scale.set(...scale);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export function createVideoLook(
  scene: THREE.Scene,
  worldRoot: THREE.Group,
  groundHeight: (x: number, z: number) => number,
  models?: FarmModels | null
): VideoLook {
  const maps = [
    grassTexture(), cropTexture(), soilTexture(), roadTexture(),
    roofTexture(), siloTexture(), wallTexture(), cowTexture(), yardTexture(),
  ];
  const [
    grassMap, cropMap, soilMap, roadMap, roofMap, siloMap, wallMap, cowMap, yardMap,
  ] = maps;

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const plane = new THREE.PlaneGeometry(1, 1);
  geometries.push(geometry, plane);

  const standard = (map: THREE.Texture, color = 0xffffff): THREE.MeshStandardMaterial => {
    const value = new THREE.MeshStandardMaterial({
      color, map, roughness: 0.92, metalness: 0.02,
      polygonOffset: true, polygonOffsetFactor: -2,
    });
    materials.push(value);
    return value;
  };
  const roadMaterial = standard(roadMap);
  const yardMaterial = standard(yardMap);
  const roofMaterial = standard(roofMap);
  const siloMaterial = standard(siloMap);
  const wallMaterial = standard(wallMap);
  const soilMaterial = standard(soilMap);
  const grassMaterial = standard(grassMap);
  const cropMaterial = standard(cropMap);
  const whiteMaterial = new THREE.MeshBasicMaterial({ color: 0xf5f4ea });
  const darkMaterial = new THREE.MeshStandardMaterial({ color: 0x5a3026, roughness: 0.8 });
  const blueMaterial = new THREE.MeshStandardMaterial({ color: 0x2b7fc4, roughness: 0.5 });
  const creamMaterial = new THREE.MeshStandardMaterial({ color: 0xe4dcc3, roughness: 0.9 });
  const cowMaterial = standard(cowMap);
  materials.push(whiteMaterial, darkMaterial, blueMaterial, creamMaterial);

  // Re-skin the procedural world with video-matched maps.
  const replacements = new Map<THREE.Material, THREE.Material>();
  worldRoot.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    if (object.parent?.name === 'world-terrain') {
      const terrain = object.material as THREE.MeshStandardMaterial;
      terrain.vertexColors = false;
      terrain.color.setHex(0xffffff);
      terrain.map = grassMap;
      terrain.roughness = 1;
      terrain.needsUpdate = true;
    }
    const source = object.material;
    if (!source || Array.isArray(source)) return;
    const mat = source as THREE.MeshStandardMaterial;
    if (!mat.color) return;
    const kind = TEXTURE_COLORS[mat.color.getHex()];
    if (!kind) return;
    let target: THREE.Material | undefined;
    if (kind === 'road') target = roadMaterial;
    if (kind === 'roof') target = roofMaterial;
    if (kind === 'silo') target = siloMaterial;
    if (kind === 'wall') target = wallMaterial;
    if (kind === 'soil') target = soilMaterial;
    if (target) {
      replacements.set(source, target);
      object.material = target;
    }
  });
  worldRoot.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const replaced = replacements.get(object.material as THREE.Material);
    if (replaced) object.material = replaced;
  });

  const layer = new THREE.Group();
  layer.name = 'farmtik-video-look';
  scene.add(layer);

  // Pale gravel lanes form the 8 m grid shared with terrain and vegetation.
  const lanes: Array<[number, number, number, number]> = DEFAULT_FIELD_LANES.map((lane) => [
    (lane.minX + lane.maxX) / 2,
    (lane.minZ + lane.maxZ) / 2,
    lane.maxX - lane.minX,
    lane.maxZ - lane.minZ,
  ]);
  for (const [x, z, w, d] of lanes) {
    const y = groundHeight(x, z);
    box(layer, roadMaterial, [x, y + 0.015, z], [w, 0.05, d], geometry, false);
    if (w > d) {
      for (const side of [-1, 1]) {
        box(layer, whiteMaterial, [x, y + 0.055, z + side * d / 2], [w, 0.04, 0.12], geometry, false);
      }
    } else {
      for (const side of [-1, 1]) {
        box(layer, whiteMaterial, [x + side * w / 2, y + 0.055, z], [0.12, 0.04, d], geometry, false);
      }
    }
  }

  // A fenced, gravel-surfaced yard with one clean row of buildings.
  const { x: ax, z: az, width: aw, depth: ad } = YARD.apron;
  const ay = groundHeight(ax, az);
  box(layer, yardMaterial, [ax, ay + 0.02, az], [aw, 0.06, ad], geometry, false);
  const dirtPatches: Array<[number, number, number, number]> = [
    [footprint('house').x, footprint('house').z, 14, 12],
    [footprint('cowBarn').x, footprint('cowBarn').z, 20, 14],
    [footprint('barn').x, footprint('barn').z, 21, 15],
    [footprint('bunker').x, footprint('bunker').z, 20, 12],
    [(plan.pasture.minX + plan.pasture.maxX) / 2,
      (plan.pasture.minZ + plan.pasture.maxZ) / 2,
      plan.pasture.maxX - plan.pasture.minX, plan.pasture.maxZ - plan.pasture.minZ],
  ];
  for (const [px, pz, pw, pd] of dirtPatches) {
    box(layer, soilMaterial, [px, groundHeight(px, pz) + 0.045, pz],
      [pw, 0.03, pd], geometry, false);
  }

  // Internal yard roads: one cross road plus a driveway to each building.
  const yardRoads: Array<[number, number, number, number]> = [
    [(plan.crossRoadFromX + plan.crossRoadToX) / 2, plan.crossRoadZ,
      plan.crossRoadToX - plan.crossRoadFromX, plan.roadWidth],
    ...plan.spurX.map((x) => [x, (plan.spurFromZ + plan.spurToZ) / 2,
      plan.roadWidth, Math.abs(plan.spurToZ - plan.spurFromZ)] as [number, number, number, number]),
  ];
  for (const [x, z, w, d] of yardRoads) {
    box(layer, roadMaterial, [x, groundHeight(x, z) + 0.055, z], [w, 0.05, d], geometry, false);
  }
  for (const side of [-1, 1]) {
    box(layer, darkMaterial, [ax + side * aw / 2, ay + 0.055, az], [0.2, 0.05, ad], geometry, false);
    box(layer, darkMaterial, [ax, ay + 0.055, az + side * ad / 2], [aw, 0.05, 0.2], geometry, false);
  }
  for (let x = ax - aw / 2 + 4; x < ax + aw / 2; x += 5) {
    for (const z of [az - ad / 2, az + ad / 2]) {
      box(layer, creamMaterial, [x, groundHeight(x, z) + 0.7, z], [0.22, 1.4, 0.22], geometry, false);
    }
  }

  // Orchard and hedgerow soften the yard edge like a working farm.
  const trunkGeometry = new THREE.CylinderGeometry(0.18, 0.26, 1.8, 8);
  const crownGeometry = new THREE.IcosahedronGeometry(1.6, 1);
  geometries.push(trunkGeometry, crownGeometry);
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x6b4c31, roughness: 1 });
  const leafMaterial = new THREE.MeshStandardMaterial({ color: 0x4e8138, roughness: 1 });
  materials.push(trunkMaterial, leafMaterial);
  const shadowGeometry = new THREE.CircleGeometry(1, 24);
  const shadowMaterial = new THREE.MeshBasicMaterial({
    color: 0x2b2417, transparent: true, opacity: 0.22, depthWrite: false,
  });
  geometries.push(shadowGeometry);
  materials.push(shadowMaterial);
  const shadowRadii: Record<string, number> = {
    Farmhouse: 7, Barn: 11, CowBarn: 12, Silo: 3.4, BunkerSilo: 10,
    Windmill: 3.2, Truck: 3, Hauler: 4.2, Chopper: 4, Cow: 1.8,
    HayBale: 1.5, FlowerStrip: 3.5,
  };
  const orchard: Array<[number, number, number]> = [];
  for (let z = plan.orchardPlant.fromZ; z <= plan.orchardPlant.toZ; z += 4) {
    orchard.push([plan.orchardPlant.x, z, 1.05]);
  }
  for (const [tx, tz, scale] of orchard) {
    const ty = groundHeight(tx, tz);
    const trunk = new THREE.Mesh(trunkGeometry, trunkMaterial);
    trunk.position.set(tx, ty + 0.9 * scale, tz);
    trunk.scale.setScalar(scale);
    trunk.castShadow = true;
    layer.add(trunk);
    const crown = new THREE.Mesh(crownGeometry, leafMaterial);
    crown.position.set(tx, ty + 2.5 * scale, tz);
    crown.scale.set(1.25 * scale, 1.45 * scale, 1.25 * scale);
    crown.castShadow = true;
    layer.add(crown);
  }
  for (let x = ax - aw / 2 + 2; x < ax + aw / 2; x += 3.4) {
    const hz = az - ad / 2 - 1.4;
    box(layer, leafMaterial, [x, groundHeight(x, hz) + 0.55, hz],
      [3.2, 1.1, 1.1], geometry, true);
  }

  // Field texture planes follow the live snapshot stages.
  const fieldPlanes = new Map<string, THREE.Mesh>();
  const materialForStage: Record<string, THREE.MeshStandardMaterial> = {
    idle: grassMaterial,
    cultivated: soilMaterial,
    seeded: soilMaterial,
    growing: grassMaterial,
    ready: cropMaterial,
    harvested: soilMaterial,
  };

  // Procedural fallback props; hidden as soon as the Blender models arrive.
  const legacyProps = new THREE.Group();
  legacyProps.name = 'video-legacy-props';
  layer.add(legacyProps);

  const mill = new THREE.Group();
  const millX = YARD.windmill.x;
  const millZ = YARD.windmill.z;
  mill.position.set(millX, groundHeight(millX, millZ), millZ);
  box(mill, creamMaterial, [0, 6, 0], [3.4, 12, 3.4], geometry);
  const millCap = new THREE.Mesh(new THREE.ConeGeometry(2.5, 2.4, 4), roofMaterial);
  millCap.position.set(0, 13, 0);
  millCap.rotation.y = Math.PI / 4;
  millCap.castShadow = true;
  mill.add(millCap);
  geometries.push(millCap.geometry);
  const blades = new THREE.Group();
  blades.position.set(0, 12.4, 2.1);
  for (let i = 0; i < 4; i += 1) {
    const blade = box(blades, whiteMaterial, [0, 3.2, 0], [0.6, 6.4, 0.16], geometry);
    blade.rotation.z = (i * Math.PI) / 2;
    blade.position.set(Math.sin((i * Math.PI) / 2) * 3.2, Math.cos((i * Math.PI) / 2) * 3.2, 0);
  }
  mill.add(blades);
  legacyProps.add(mill);

  const barn = new THREE.Group();
  const barnX = YARD.barn.x;
  const barnZ = YARD.barn.z;
  barn.position.set(barnX, groundHeight(barnX, barnZ), barnZ);
  box(barn, wallMaterial, [0, 0.1, 0], [24, 0.2, 8], geometry, false);
  box(barn, roofMaterial, [0, 4.6, -1.2], [25, 0.5, 6.4], geometry);
  for (const x of [-11, -5.5, 0, 5.5, 11]) {
    box(barn, darkMaterial, [x, 2.3, -3.8], [0.35, 4.4, 0.35], geometry);
    box(barn, darkMaterial, [x, 2.3, 3.8], [0.35, 4.4, 0.35], geometry);
  }
  box(barn, darkMaterial, [0, 1.25, 3.6], [23, 0.25, 0.35], geometry);
  for (let i = 0; i < 9; i += 1) {
    const cow = new THREE.Group();
    const cx = -9.5 + i * 2.35;
    cow.position.set(cx, 0.65, 4.5);
    box(cow, cowMaterial, [0, 0, 0], [1.5, 0.85, 0.72], geometry);
    box(cow, cowMaterial, [0, 0.18, 0.6], [0.55, 0.55, 0.5], geometry);
    for (const dx of [-0.5, 0.5]) {
      for (const dz of [-0.22, 0.22]) {
        box(cow, darkMaterial, [dx, -0.55, dz], [0.16, 0.6, 0.16], geometry, false);
      }
    }
    barn.add(cow);
  }
  legacyProps.add(barn);

  const shed = new THREE.Group();
  const shedX = YARD.house.x;
  const shedZ = YARD.house.z;
  shed.position.set(shedX, groundHeight(shedX, shedZ), shedZ);
  box(shed, creamMaterial, [0, 1.8, 0], [11, 3.6, 8], geometry);
  box(shed, roofMaterial, [0, 4.1, 0], [12.5, 0.6, 9], geometry);
  box(shed, darkMaterial, [0, 1.6, 4.1], [2.6, 3, 0.2], geometry, false);
  legacyProps.add(shed);

  const silo = new THREE.Group();
  const siloX = YARD.silos[0].x;
  const siloZ = YARD.silos[0].z;
  silo.position.set(siloX, groundHeight(siloX, siloZ), siloZ);
  const siloBodyMesh = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 9, 16), siloMaterial);
  siloBodyMesh.position.y = 4.5;
  siloBodyMesh.castShadow = true;
  silo.add(siloBodyMesh);
  geometries.push(siloBodyMesh.geometry);
  const siloCap = new THREE.Mesh(new THREE.ConeGeometry(2.3, 2.2, 16), roofMaterial);
  siloCap.position.y = 10.1;
  siloCap.castShadow = true;
  silo.add(siloCap);
  geometries.push(siloCap.geometry);
  legacyProps.add(silo);

  const truck = new THREE.Group();
  const truckX = YARD.truck.x;
  const truckZ = YARD.truck.z;
  truck.position.set(truckX, groundHeight(truckX, truckZ), truckZ);
  box(truck, blueMaterial, [0, 0.9, 0], [3.4, 1.1, 1.7], geometry);
  box(truck, blueMaterial, [-0.9, 1.8, 0], [1.5, 1, 1.5], geometry);
  box(truck, siloMaterial, [-0.9, 1.85, 0.78], [1.1, 0.5, 0.08], geometry, false);
  for (const dx of [-1.1, 1.1]) {
    for (const dz of [-0.85, 0.85]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.26, 12), darkMaterial);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(dx, 0.45, dz);
      wheel.castShadow = true;
      truck.add(wheel);
      geometries.push(wheel.geometry);
    }
  }
  legacyProps.add(truck);

  const blenderProps = new THREE.Group();
  blenderProps.name = 'farmtik-blender-yard';
  layer.add(blenderProps);
  let blenderBuilt = false;
  let blenderRotor: THREE.Object3D | null = null;

  // The procedural vegetation only avoids a static rectangle, so trees can end
  // up inside the southern fields and every expansion field. Hide those
  // instances against the real snapshot bounds instead.
  const vegetationMeshes: THREE.InstancedMesh[] = [];
  worldRoot.traverse((object) => {
    if (object instanceof THREE.InstancedMesh && [
      'tree-trunks', 'tree-crowns', 'roadside-bushes', 'grass-tufts',
    ].includes(object.name)) vegetationMeshes.push(object);
  });
  const originalMatrices = new Map<THREE.InstancedMesh, THREE.Matrix4[]>();
  const hiddenMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  const scratchPosition = new THREE.Vector3();
  let clearanceSignature = '';

  function clearVegetation(snapshot: GameSnapshot): void {
    const signature = fieldSignature(snapshot.fields);
    if (signature === clearanceSignature) return;
    clearanceSignature = signature;
    for (const mesh of vegetationMeshes) {
      let originals = originalMatrices.get(mesh);
      if (!originals) {
        originals = [];
        for (let index = 0; index < mesh.count; index += 1) {
          const matrix = new THREE.Matrix4();
          mesh.getMatrixAt(index, matrix);
          originals.push(matrix.clone());
        }
        originalMatrices.set(mesh, originals);
      }
      originals.forEach((matrix, index) => {
        scratchPosition.setFromMatrixPosition(matrix);
        const onLane = DEFAULT_FIELD_LANES.some((lane) =>
          scratchPosition.x >= lane.minX - 3 && scratchPosition.x <= lane.maxX + 3
          && scratchPosition.z >= lane.minZ - 3 && scratchPosition.z <= lane.maxZ + 3);
        const blocked = onLane
          || insideAnyField(scratchPosition.x, scratchPosition.z, snapshot.fields, 3);
        mesh.setMatrixAt(index, blocked ? hiddenMatrix : matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  function place(
    name: 'Farmhouse' | 'Barn' | 'CowBarn' | 'BunkerSilo' | 'Windmill' | 'Truck' | 'Hauler' | 'Chopper' | 'Cow' | 'HayBale' | 'FlowerStrip' | 'Silo',
    at: { x: number; z: number },
    rotation = 0,
    scale = 1
  ): THREE.Group {
    const group = models!.spawn(name);
    group.position.set(at.x, groundHeight(at.x, at.z), at.z);
    group.rotation.y = rotation;
    group.scale.setScalar(scale);
    blenderProps.add(group);
    const shadow = new THREE.Mesh(shadowGeometry, shadowMaterial);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(at.x, groundHeight(at.x, at.z) + 0.09, at.z);
    const radius = (shadowRadii[name] ?? 3) * scale;
    shadow.scale.set(radius, radius * 0.78, 1);
    blenderProps.add(shadow);
    return group;
  }

  function buildBlenderYard(): void {
    if (!models) return;
    place('Farmhouse', YARD.house, 0.08);
    place('Barn', YARD.barn, -0.04);
    place('CowBarn', YARD.cowBarn, 0.05);
    for (const at of YARD.silos) place('Silo', at);
    place('BunkerSilo', YARD.bunker, -0.03, 1.15);
    const windmill = place('Windmill', YARD.windmill, 0, 1.1);
    blenderRotor = windmill.getObjectByName('WindmillRotor') ?? null;
    place('Truck', YARD.truck, Math.PI / 2, 1.2);
    place('Chopper', YARD.chopper, 0, 1.6);
    place('Hauler', YARD.hauler, -Math.PI / 2, 1.6);
    for (const at of YARD.cows) {
      place('Cow', at, Math.PI, 2.3);
      box(layer, creamMaterial, [at.x, groundHeight(at.x, at.z) + 0.55, at.z - 2.3],
        [0.16, 1.1, 0.16], geometry, false);
    }
    for (const at of YARD.hay) place('HayBale', at, 0, 1.5);
    for (const at of YARD.flowers) place('FlowerStrip', at, 0, 1.4);
    legacyProps.visible = false;
  }

  function syncField(field: FieldSnapshot): void {
    let planeMesh = fieldPlanes.get(field.id);
    if (!planeMesh) {
      planeMesh = new THREE.Mesh(plane, materialForStage[field.stage] ?? grassMaterial);
      planeMesh.rotation.x = -Math.PI / 2;
      planeMesh.receiveShadow = true;
      planeMesh.name = `video-field-${field.id}`;
      layer.add(planeMesh);
      fieldPlanes.set(field.id, planeMesh);
    }
    const cx = field.bounds.x + field.bounds.width / 2;
    const cz = field.bounds.z + field.bounds.depth / 2;
    planeMesh.position.set(cx, groundHeight(cx, cz) + 0.23, cz);
    planeMesh.scale.set(field.bounds.width, field.bounds.depth, 1);
    planeMesh.material = materialForStage[field.stage] ?? grassMaterial;
  }

  return {
    update(snapshot, dtSeconds) {
      clearVegetation(snapshot);
      if (!blenderBuilt && models?.ready) {
        buildBlenderYard();
        blenderBuilt = true;
      }
      blades.rotation.z += Math.min(dtSeconds, 0.1) * 0.55;
      if (blenderRotor) blenderRotor.rotation.z -= Math.min(dtSeconds, 0.1) * 0.28;
      for (const field of snapshot.fields) syncField(field);
      for (const [id, mesh] of fieldPlanes) {
        if (!snapshot.fields.some((field) => field.id === id)) {
          mesh.removeFromParent();
          fieldPlanes.delete(id);
        }
      }
      worldRoot.traverse((object) => {
        if (!(object instanceof THREE.Mesh) || object.name !== 'plot') return;
        const fieldId = object.parent?.name.replace('field-', '') ?? '';
        const field = snapshot.fields.find((entry) => entry.id === fieldId);
        if (!field) return;
        const color = field.stage === 'ready' ? 0xe2ba45
          : field.stage === 'idle' || field.stage === 'growing' ? 0x8bd742
            : 0x6b4a2c;
        (object.material as THREE.MeshStandardMaterial).color.setHex(color);
      });
    },
    markers(snapshot, names) {
      const result: WorldMarker[] = [
        { id: 'mill', label: 'Windmühle', position: { ...YARD.windmill, y: 13 } },
        { id: 'house', label: 'Hofhaus', position: { ...YARD.house, y: 8 } },
        { id: 'barn', label: 'Scheune', position: { ...YARD.barn, y: 10 } },
        { id: 'cowbarn', label: 'Kuhstall', position: { ...YARD.cowBarn, y: 6 } },
        { id: 'silo-1', label: 'Silo 1', position: { ...YARD.silos[0], y: 14 } },
        { id: 'silo-2', label: 'Silo 2', position: { ...YARD.silos[1], y: 14 } },
        { id: 'bunker', label: 'Bunkersilo', position: { ...YARD.bunker, y: 6 } },
        { id: 'chopper', label: 'Häcksler', position: { ...YARD.chopper, y: 5 } },
        { id: 'hauler', label: 'Abfahrer', position: { ...YARD.hauler, y: 4 } },
        { id: 'truck', label: 'Hoftraktor', position: { ...YARD.truck, y: 3 } },
      ];
      for (const field of snapshot.fields) {
        result.push({
          id: `field-${field.id}`,
          label: `${field.name} · ${Math.round(field.progress * 100)} %`,
          position: {
            x: field.bounds.x + field.bounds.width / 2,
            y: 2.5,
            z: field.bounds.z + field.bounds.depth / 2,
          },
        });
      }
      for (const machine of snapshot.machines) {
        const viewer = names?.get(machine.id);
        result.push({
          id: `machine-${machine.id}`,
          label: `@${viewer ?? machine.id.replace(/-1$/, '')} · ${machine.status}`,
          position: { x: machine.position.x, y: 3.4, z: machine.position.z },
        });
      }
      return result;
    },
    dispose() {
      for (const mesh of fieldPlanes.values()) mesh.removeFromParent();
      fieldPlanes.clear();
      layer.removeFromParent();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const map of maps) map.dispose();
      blenderRotor = null;
    },
  };
}
