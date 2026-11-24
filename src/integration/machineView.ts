/**
 * Boss-owned integration glue: machine silhouettes driven by snapshots.
 * Blender models are used as soon as they load; the procedural shapes remain
 * as a fallback and for headless tests without the GLB.
 */
import * as THREE from 'three';
import type { GameSnapshot, MachineKind, MachineStatus, Vec3 } from '../types';
import type { FarmModels, FarmModelName } from './blenderModels';

interface MachineVisual {
  root: THREE.Group;
  wheels: THREE.Mesh[];
  spinAxis: 'x' | 'y';
  lamp: THREE.MeshStandardMaterial;
  lampMesh: THREE.Mesh;
  last: Vec3;
  distance: number;
  kind: MachineKind;
  id: string;
  modelName: FarmModelName;
  usingBlender: boolean;
}

export interface MachineView {
  update(
    snapshot: GameSnapshot,
    groundHeight: (x: number, z: number) => number,
    dtSeconds: number
  ): void;
  dispose(): void;
}

const STATUS_COLORS: Record<MachineStatus, number> = {
  idle: 0x94a3b8,
  routing: 0x38bdf8,
  working: 0x22c55e,
  blocked: 0xef4444,
  refueling: 0xf59e0b,
  offline: 0x475569,
};

const MODEL_FOR: Record<MachineKind, FarmModelName> = {
  tractor: 'Tractor',
  seeder: 'Seeder',
  harvester: 'Harvester',
  trailer: 'Trailer',
  yardRobot: 'YardRobot',
};

const LAMP_POSITION: Record<MachineKind, [number, number, number]> = {
  tractor: [0, 3.15, -0.55],
  seeder: [0, 2.5, 0.35],
  harvester: [0, 3.75, -1.15],
  trailer: [0, 2.2, -1.86],
  yardRobot: [0, 2.05, 0.3],
};

export function createMachineView(
  scene: THREE.Scene,
  models?: FarmModels | null,
  modelFor?: (machineId: string) => FarmModelName | undefined
): MachineView {
  const root = new THREE.Group();
  root.name = 'farmtik-machines';
  scene.add(root);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const visuals = new Map<string, MachineVisual>();
  const lampGeometry = new THREE.SphereGeometry(0.14, 10, 8);
  geometries.push(lampGeometry);

  function material(color: number, metalness = 0.15): THREE.MeshStandardMaterial {
    const value = new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness });
    materials.push(value);
    return value;
  }

  function box(
    parent: THREE.Object3D,
    size: [number, number, number],
    position: [number, number, number],
    mat: THREE.Material
  ): THREE.Mesh {
    const geometry = new THREE.BoxGeometry(...size);
    geometries.push(geometry);
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.position.set(...position);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  function cylinder(
    parent: THREE.Object3D,
    radius: number,
    length: number,
    position: [number, number, number],
    mat: THREE.Material,
    segments = 14
  ): THREE.Mesh {
    const geometry = new THREE.CylinderGeometry(radius, radius, length, segments);
    geometries.push(geometry);
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.position.set(...position);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }

  function wheel(
    parent: THREE.Object3D,
    x: number,
    z: number,
    radius: number,
    width: number,
    tread: THREE.Material
  ): THREE.Mesh {
    const pivot = new THREE.Group();
    pivot.position.set(x, radius, z);
    pivot.rotation.z = Math.PI / 2;
    parent.add(pivot);
    const mesh = cylinder(pivot, radius, width, [0, 0, 0], tread, 16);
    cylinder(pivot, radius * 0.45, width + 0.03, [0, 0, 0], material(0xcbd5e1), 12);
    return mesh;
  }

  function wheels(
    parent: THREE.Object3D,
    halfTrack: number,
    frontZ: number,
    rearZ: number,
    frontRadius: number,
    rearRadius: number,
    width: number,
    tread: THREE.Material
  ): THREE.Mesh[] {
    return [
      wheel(parent, -halfTrack, frontZ, frontRadius, width, tread),
      wheel(parent, halfTrack, frontZ, frontRadius, width, tread),
      wheel(parent, -halfTrack, rearZ, rearRadius, width, tread),
      wheel(parent, halfTrack, rearZ, rearRadius, width, tread),
    ];
  }

  function procedural(group: THREE.Group, kind: MachineKind): THREE.Mesh[] {
    const rubber = material(0x202827, 0.02);
    let rolling: THREE.Mesh[];

    if (kind === 'tractor') {
      const red = material(0xc0392b);
      const dark = material(0x243b32);
      box(group, [1.7, 0.85, 3.0], [0, 0.9, 0], red);
      box(group, [1.45, 0.72, 1.3], [0, 1.25, 1.05], red);
      box(group, [1.55, 1.15, 1.25], [0, 1.95, -0.55], dark);
      box(group, [1.65, 0.14, 1.35], [0, 2.57, -0.55], red);
      cylinder(group, 0.07, 0.8, [0.5, 2.0, 1.05], material(0x4b5563));
      rolling = wheels(group, 0.95, 1.2, -1.05, 0.43, 0.62, 0.3, rubber);
    } else if (kind === 'seeder') {
      const green = material(0x3f8f4a);
      const lime = material(0x9acd4a);
      box(group, [1.8, 0.8, 2.6], [0, 1.0, 0], green);
      box(group, [1.6, 0.85, 1.4], [0, 1.8, -0.25], lime);
      box(group, [3.4, 0.22, 0.32], [0, 0.42, 1.6], material(0x5b6570));
      for (let i = -3; i <= 3; i += 1) {
        box(group, [0.08, 0.45, 0.08], [i * 0.45, 0.22, 1.6], material(0xa8b0b8));
      }
      rolling = wheels(group, 0.98, 0.95, -0.95, 0.4, 0.5, 0.26, rubber);
    } else if (kind === 'harvester') {
      const yellow = material(0xe0b422);
      const cream = material(0xf3ead2);
      const dark = material(0x26313a);
      box(group, [2.2, 1.5, 3.2], [0, 1.35, -0.35], yellow);
      box(group, [1.3, 1.05, 1.1], [-0.4, 2.5, -1.0], dark);
      box(group, [4.4, 0.36, 1.05], [0, 0.75, 2.2], cream);
      for (let i = -4; i <= 4; i += 1) {
        box(group, [0.1, 0.55, 0.9], [i * 0.48, 1.02, 2.2], material(0xb9c2ca));
      }
      const reel = cylinder(group, 0.5, 4.0, [0, 1.5, 2.65], material(0x8b95a0), 12);
      reel.rotation.z = Math.PI / 2;
      rolling = wheels(group, 1.2, 1.05, -1.3, 0.55, 0.78, 0.36, rubber);
    } else if (kind === 'trailer') {
      const steel = material(0x7d8794);
      box(group, [2.3, 0.35, 3.6], [0, 1.05, 0], steel);
      box(group, [2.35, 0.7, 0.18], [0, 1.5, 1.75], steel);
      box(group, [2.35, 0.7, 0.18], [0, 1.5, -1.75], steel);
      box(group, [0.18, 0.7, 3.6], [-1.15, 1.5, 0], steel);
      box(group, [0.18, 0.7, 3.6], [1.15, 1.5, 0], steel);
      box(group, [0.28, 0.28, 1.4], [0, 0.85, 2.4], material(0x4b5563));
      rolling = wheels(group, 1.15, 1.1, -1.1, 0.42, 0.42, 0.26, rubber);
    } else {
      const blue = material(0x2f6fb0);
      box(group, [1.5, 0.55, 1.8], [0, 0.55, 0], blue);
      cylinder(group, 0.09, 0.9, [0, 1.15, -0.4], material(0x4b5563));
      box(group, [0.65, 0.2, 0.2], [0, 1.62, -0.4], material(0x111827));
      rolling = wheels(group, 0.82, 0.6, -0.6, 0.3, 0.3, 0.2, rubber);
    }
    return rolling;
  }

  function applyVisual(visual: MachineVisual): void {
    visual.root.clear();
    if (models?.ready) {
      const clone = models.spawn(visual.modelName);
      visual.root.add(clone);
      const rolling: THREE.Mesh[] = [];
      clone.traverse((object) => {
        if (object instanceof THREE.Mesh && object.name.startsWith('Wheel_') && !object.name.includes('_Hub')) {
          rolling.push(object);
        }
      });
      visual.wheels = rolling;
      visual.spinAxis = 'x';
      visual.usingBlender = true;
    } else {
      visual.wheels = procedural(visual.root, visual.kind);
      visual.spinAxis = 'y';
      visual.usingBlender = false;
    }
    visual.lampMesh = new THREE.Mesh(lampGeometry, visual.lamp);
    visual.lampMesh.position.set(...LAMP_POSITION[visual.kind]);
    visual.root.add(visual.lampMesh);
  }

  function build(kind: MachineKind, at: Vec3, id: string, modelName: FarmModelName): MachineVisual {
    const group = new THREE.Group();
    group.name = `machine:${kind}`;
    const lamp = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      emissive: 0x94a3b8,
      emissiveIntensity: 0.9,
      roughness: 0.3,
    });
    materials.push(lamp);
    const visual: MachineVisual = {
      root: group,
      wheels: [],
      spinAxis: 'y',
      lamp,
      lampMesh: new THREE.Mesh(lampGeometry, lamp),
      last: { ...at },
      distance: 0,
      kind,
      id,
      modelName,
      usingBlender: false,
    };
    applyVisual(visual);
    group.position.set(at.x, at.y, at.z);
    return visual;
  }

  return {
    update(snapshot, groundHeight, dtSeconds) {
      const present = new Set<string>();
      for (const machine of snapshot.machines) {
        present.add(machine.id);
        let visual = visuals.get(machine.id);
        const requestedModel = modelFor?.(machine.id) ?? MODEL_FOR[machine.kind];
        if (!visual) {
          visual = build(machine.kind, machine.position, machine.id, requestedModel);
          visuals.set(machine.id, visual);
          root.add(visual.root);
        } else if (visual.modelName !== requestedModel) {
          visual.modelName = requestedModel;
          applyVisual(visual);
        }
        if (models?.ready && !visual.usingBlender) applyVisual(visual);

        const x = machine.position.x;
        const z = machine.position.z;
        visual.root.position.set(x, groundHeight(x, z) + 0.04, z);
        const dx = x - visual.last.x;
        const dz = z - visual.last.z;
        if (Math.abs(dx) + Math.abs(dz) > 0.001) {
          visual.root.rotation.y = Math.atan2(dx, dz);
          visual.distance += Math.hypot(dx, dz);
        }
        const spin = visual.distance / 0.5;
        for (const wheelMesh of visual.wheels) {
          if (visual.spinAxis === 'x') wheelMesh.rotation.x = spin;
          else wheelMesh.rotation.y = spin;
        }
        const color = STATUS_COLORS[machine.status];
        visual.lamp.color.setHex(color);
        visual.lamp.emissive.setHex(color);
        visual.lamp.emissiveIntensity = machine.status === 'working' ? 1.4 : 0.8;
        visual.last = { ...machine.position };
      }
      for (const [id, visual] of visuals) {
        if (present.has(id)) continue;
        visual.root.removeFromParent();
        visuals.delete(id);
      }
      void dtSeconds;
    },
    dispose() {
      root.removeFromParent();
      for (const geometry of geometries) geometry.dispose();
      for (const mat of materials) mat.dispose();
      visuals.clear();
    },
  };
}
