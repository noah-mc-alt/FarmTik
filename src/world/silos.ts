/**
 * Expansion bunker silos: concrete block bays, slab, gravel forecourt,
 * floodlighting, crop-specific fill level and a small crop sign.
 */
import * as THREE from 'three';
import type { CropKind, SiloState } from '../types';
import type { WorldAssets } from './assets';

export interface SiloLayer {
  object: THREE.Group;
  /** Adds or updates a silo by id; safe to call on every snapshot. */
  upsert(silo: SiloState): void;
  /** Removes one silo and all of its meshes. */
  remove(id: string): boolean;
  readonly count: number;
  dispose(): void;
}

const dummy = new THREE.Object3D();

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
}

function fillMaterial(assets: WorldAssets, crop: CropKind): THREE.MeshStandardMaterial {
  if (crop === 'corn') return assets.fillCorn;
  if (crop === 'grass') return assets.fillGrass;
  return assets.fillWheat;
}

class BunkerSiloView {
  readonly group = new THREE.Group();
  private readonly fill: THREE.Mesh;
  private readonly sign: THREE.Mesh;
  private readonly light: THREE.PointLight | null;

  constructor(
    silo: SiloState,
    private readonly assets: WorldAssets,
    groundHeight: (x: number, z: number) => number,
    withLight: boolean,
  ) {
    this.group.name = `expansion-silo-${silo.id}`;
    this.group.userData.siloId = silo.id;
    this.group.position.set(silo.position.x, groundHeight(silo.position.x, silo.position.z), silo.position.z);

    const slab = new THREE.Mesh(assets.unitBox, assets.concrete);
    slab.name = 'silo-slab';
    slab.position.y = 0.2;
    slab.scale.set(16, 0.4, 8);
    slab.receiveShadow = true;
    this.group.add(slab);

    // Concrete blocks with visible seams: two courses on both long sides and both ends.
    const blocks: Array<[number, number, number]> = [];
    for (const side of [-1, 1]) {
      for (let i = 0; i < 8; i += 1) {
        const x = -7 + i * 2;
        blocks.push([x, side * 3.6, 0.9], [x, side * 3.6, 2.05]);
      }
    }
    for (const side of [-1, 1]) {
      for (let i = 0; i < 2; i += 1) {
        const z = -1.6 + i * 3.2;
        blocks.push([side * 7.7, z, 0.9], [side * 7.7, z, 2.05]);
      }
    }
    const walls = new THREE.InstancedMesh(assets.unitBox, assets.concrete, blocks.length);
    walls.name = 'silo-concrete-blocks';
    walls.castShadow = true;
    walls.receiveShadow = true;
    blocks.forEach(([x, z, y], index) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1.85, 1.05, 0.55);
      dummy.updateMatrix();
      walls.setMatrixAt(index, dummy.matrix);
    });
    walls.instanceMatrix.needsUpdate = true;
    this.group.add(walls);

    this.fill = new THREE.Mesh(assets.unitBox, fillMaterial(assets, silo.crop));
    this.fill.name = 'silo-fill';
    this.fill.castShadow = true;
    this.group.add(this.fill);

    const forecourt = new THREE.Mesh(assets.unitBox, assets.gravel);
    forecourt.name = 'silo-forecourt';
    forecourt.position.set(0, 0.07, 7);
    forecourt.scale.set(19, 0.14, 7);
    forecourt.receiveShadow = true;
    this.group.add(forecourt);

    for (const side of [-1, 1]) {
      const pole = new THREE.Mesh(assets.siloBody, assets.metal);
      pole.name = `silo-lamp-pole-${side}`;
      pole.position.set(side * 7.5, 2, 6);
      pole.scale.set(0.14, 4, 0.14);
      pole.castShadow = true;
      this.group.add(pole);
      const lamp = new THREE.Mesh(assets.unitBox, assets.lampGlow);
      lamp.name = `silo-lamp-${side}`;
      lamp.position.set(side * 7.5, 4.1, 6);
      lamp.scale.set(1.1, 0.3, 0.7);
      this.group.add(lamp);
    }

    this.light = withLight ? new THREE.PointLight(0xffe0a3, 1.1, 22, 2) : null;
    if (this.light) {
      this.light.name = 'silo-floodlight';
      this.light.position.set(0, 4.4, 6);
      this.group.add(this.light);
    }

    this.sign = new THREE.Mesh(assets.unitBox, fillMaterial(assets, silo.crop));
    this.sign.name = `silo-crop-sign-${silo.crop}`;
    this.sign.position.set(0, 1.3, 4.05);
    this.sign.scale.set(2.4, 1.2, 0.18);
    this.group.add(this.sign);

    this.update(silo);
  }

  update(silo: SiloState): void {
    this.group.userData.crop = silo.crop;
    this.group.userData.fill = clamp01(silo.capacity > 0 ? silo.fill / silo.capacity : 0);
    const ratio = this.group.userData.fill as number;
    const height = Math.max(0.04, ratio * 3.2);
    this.fill.scale.set(14.4, height, 5.7);
    this.fill.position.y = 0.4 + height / 2;
    this.fill.material = fillMaterial(this.assets, silo.crop);
    this.sign.material = fillMaterial(this.assets, silo.crop);
    this.sign.name = `silo-crop-sign-${silo.crop}`;
  }

  dispose(): void {
    this.group.removeFromParent();
  }
}

export function createSiloLayer(
  assets: WorldAssets,
  groundHeight: (x: number, z: number) => number,
): SiloLayer {
  const object = new THREE.Group();
  object.name = 'world-silos';
  const views = new Map<string, BunkerSiloView>();

  return {
    object,
    get count() {
      return views.size;
    },
    upsert(silo) {
      let view = views.get(silo.id);
      if (!view) {
        view = new BunkerSiloView(silo, assets, groundHeight, views.size < 4);
        views.set(silo.id, view);
        object.add(view.group);
      } else {
        view.group.position.x = silo.position.x;
        view.group.position.z = silo.position.z;
        view.group.position.y = groundHeight(silo.position.x, silo.position.z);
      }
      view.update(silo);
    },
    remove(id) {
      const view = views.get(id);
      if (!view) return false;
      view.dispose();
      views.delete(id);
      return true;
    },
    dispose() {
      for (const view of views.values()) view.dispose();
      views.clear();
      object.removeFromParent();
    },
  };
}
