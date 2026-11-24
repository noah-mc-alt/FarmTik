/**
 * Visible construction animation: hazard-marked build area, an excavator with a
 * moving boom, rising scaffold and a completion flash. Pure Three.js, no assets.
 */
import * as THREE from 'three';
import type { ExpansionKind, Vec3 } from '../types';
import type { WorldAssets } from './assets';

export interface ConstructionLayer {
  object: THREE.Group;
  /** Starts a build animation; onComplete fires once when the site clears. */
  play(
    kind: ExpansionKind,
    at: Vec3,
    onComplete?: (kind: ExpansionKind, at: Vec3) => void,
  ): void;
  update(dt: number): void;
  readonly activeCount: number;
  dispose(): void;
}

interface Site {
  group: THREE.Group;
  marker: THREE.Group;
  scaffold: THREE.Group;
  machine: THREE.Group;
  boom: THREE.Group;
  completion: THREE.Group;
  elapsed: number;
  duration: number;
  kind: ExpansionKind;
  at: Vec3;
  onComplete?: (kind: ExpansionKind, at: Vec3) => void;
}

const DURATION = 4.5;
const dummy = new THREE.Object3D();

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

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
  parent.add(mesh);
  return mesh;
}

function makeMarker(assets: WorldAssets, kind: ExpansionKind): THREE.Group {
  const marker = new THREE.Group();
  marker.name = 'construction-marker';
  const size = kind === 'silo' ? 20 : kind === 'yard' ? 14 : 18;
  const panel = box(marker, assets, assets.marker, [0, 0.04, 0], [size, 0.08, size], 'construction-ground');
  panel.receiveShadow = false;
  const stripeCount = 8;
  const stripes = new THREE.InstancedMesh(assets.unitBox, assets.hazardYellow, stripeCount);
  stripes.name = 'construction-stripes-yellow';
  for (let i = 0; i < stripeCount; i += 1) {
    const side = i < 4 ? -1 : 1;
    const offset = ((i % 4) - 1.5) * (size / 4);
    dummy.position.set(offset, 0.12, side * size / 2);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(size / 5, 0.14, 0.5);
    dummy.updateMatrix();
    stripes.setMatrixAt(i, dummy.matrix);
  }
  stripes.instanceMatrix.needsUpdate = true;
  marker.add(stripes);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box(marker, assets, assets.hazardBlack, [sx * size / 2, 0.9, sz * size / 2], [0.45, 1.8, 0.45], 'construction-corner');
    }
  }
  return marker;
}

function makeScaffold(assets: WorldAssets, kind: ExpansionKind): THREE.Group {
  const scaffold = new THREE.Group();
  scaffold.name = 'construction-scaffold';
  const half = kind === 'silo' ? 8 : 7;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box(scaffold, assets, assets.markerFrame, [sx * half, 2, sz * half], [0.22, 4, 0.22], 'scaffold-post');
    }
  }
  for (const sz of [-1, 1]) {
    box(scaffold, assets, assets.markerFrame, [0, 4, sz * half], [half * 2, 0.22, 0.22], 'scaffold-beam');
  }
  return scaffold;
}

function makeMachine(assets: WorldAssets): { machine: THREE.Group; boom: THREE.Group } {
  const machine = new THREE.Group();
  machine.name = 'construction-excavator';
  box(machine, assets, assets.hazardBlack, [-0.85, 0.35, 0], [3.4, 0.7, 2], 'excavator-track-left');
  box(machine, assets, assets.hazardBlack, [0.85, 0.35, 0], [3.4, 0.7, 2], 'excavator-track-right');
  box(machine, assets, assets.machineYellow, [0, 1.1, 0], [3.4, 0.9, 2.1], 'excavator-chassis');
  box(machine, assets, assets.metal, [-0.9, 2, 0], [1.3, 1.3, 1.4], 'excavator-cab');
  const boom = new THREE.Group();
  boom.name = 'excavator-boom';
  boom.position.set(1, 1.7, 0);
  box(boom, assets, assets.machineYellow, [1.5, 0, 0], [3, 0.42, 0.42], 'boom');
  const arm = new THREE.Group();
  arm.position.set(3, 0, 0);
  arm.rotation.z = -0.5;
  box(arm, assets, assets.machineYellow, [1, 0, 0], [2, 0.32, 0.32], 'arm');
  box(arm, assets, assets.hazardBlack, [2.1, -0.25, 0], [0.7, 0.6, 0.9], 'bucket');
  boom.add(arm);
  machine.add(boom);
  return { machine, boom };
}

export function createConstructionLayer(
  assets: WorldAssets,
  groundHeight: (x: number, z: number) => number,
): ConstructionLayer {
  const object = new THREE.Group();
  object.name = 'world-construction';
  const sites: Site[] = [];

  return {
    object,
    get activeCount() {
      return sites.length;
    },
    play(kind, at, onComplete) {
      const group = new THREE.Group();
      group.name = `construction-${kind}`;
      group.position.set(at.x, groundHeight(at.x, at.z), at.z);
      const marker = makeMarker(assets, kind);
      const scaffold = makeScaffold(assets, kind);
      const { machine, boom } = makeMachine(assets);
      const completion = new THREE.Group();
      completion.name = 'construction-complete';
      const span = kind === 'silo' ? 18 : 14;
      for (const side of [-1, 1]) {
        box(completion, assets, assets.marker, [0, 0.2, side * span / 2], [span, 0.3, 0.6], 'completion-bar');
        box(completion, assets, assets.marker, [side * span / 2, 0.2, 0], [0.6, 0.3, span], 'completion-bar');
      }
      completion.visible = false;
      group.add(marker, scaffold, machine, completion);
      object.add(group);
      sites.push({
        group, marker, scaffold, machine, boom, completion,
        elapsed: 0, duration: DURATION, kind, at: { ...at }, onComplete,
      });
    },
    update(dt) {
      if (sites.length === 0 || dt <= 0) return;
      for (let i = sites.length - 1; i >= 0; i -= 1) {
        const site = sites[i];
        site.elapsed += dt;
        const t = clamp01(site.elapsed / site.duration);
        const grow = clamp01((t - 0.1) / 0.55);
        site.marker.scale.setScalar(t > 0.85 ? 1 - (t - 0.85) / 0.15 : 0.7 + Math.min(1, t / 0.15) * 0.3);
        site.scaffold.scale.y = Math.max(0.01, grow);
        site.scaffold.visible = t < 0.9;
        site.machine.position.x = Math.sin(t * Math.PI * 5) * 3.5;
        site.machine.position.z = Math.cos(t * Math.PI * 3) * 1.2;
        site.boom.rotation.z = Math.sin(t * Math.PI * 8) * 0.42;
        if (t > 0.86) {
          site.completion.visible = true;
          site.completion.scale.setScalar(1 + (t - 0.86) * 7);
        }
        if (t >= 1) {
          site.group.removeFromParent();
          sites.splice(i, 1);
          site.onComplete?.(site.kind, site.at);
        }
      }
    },
    dispose() {
      for (const site of sites) site.group.removeFromParent();
      sites.length = 0;
      object.removeFromParent();
    },
  };
}
