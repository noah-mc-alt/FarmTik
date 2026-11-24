/**
 * Field visualisation. FieldBounds.x/z are the MINIMUM corner (as in gameplay's
 * fieldCenter), so the plot centre is x + width/2, z + depth/2.
 *
 * Every stage has a distinct silhouette:
 *   idle        grassy plot
 *   cultivated  dark soil with visible plough furrows
 *   seeded      furrows + tiny brown seed mounds
 *   growing     green stalks whose height follows progress
 *   ready       full-height stalks with crop-coloured heads
 *   harvested   short stubble plus hay bales
 */
import * as THREE from 'three';
import type { CropKind, FieldBounds, FieldSnapshot, FieldStage, GameSnapshot } from '../types';
import type { WorldAssets } from './assets';
import { createRng, hashString } from './random';
import type { WorldLayout } from './types';

const FIELD_TOP = 0.2;

export interface CropStyle {
  /** Mature stem height in metres. */
  height: number;
  stalkScale: number;
  headScale: number;
  headColor: number;
  leafColor: number;
  tasselColor: number;
  cobColor: number;
  /** Per-plant height spread; 0.22 means roughly +/-13%. */
  heightVariation: number;
  /** Agronomic row and in-row spacing in metres. */
  rowSpacing: number;
  plantSpacing: number;
}

// Narrow 50-75 cm rows at high plant density and roughly 2.7 m tall maize
// produce the dense "green wall" seen in the reference video.
const CROP_STYLES: Record<CropKind, CropStyle> = {
  wheat: {
    height: 1.35, stalkScale: 0.9, headScale: 1.4, headColor: 0xe0bb55,
    leafColor: 0x86a85a, tasselColor: 0xe0bb55, cobColor: 0xe0bb55,
    heightVariation: 0.12, rowSpacing: 0.5, plantSpacing: 0.45,
  },
  corn: {
    height: 2.7, stalkScale: 1.7, headScale: 1.5, headColor: 0xd2a94f,
    leafColor: 0x356f2b, tasselColor: 0xd8b45a, cobColor: 0xf0c94e,
    heightVariation: 0.22, rowSpacing: 0.6, plantSpacing: 0.65,
  },
  grass: {
    height: 0.65, stalkScale: 0.7, headScale: 1, headColor: 0x9ac45f,
    leafColor: 0x6f9a4b, tasselColor: 0x9ac45f, cobColor: 0x9ac45f,
    heightVariation: 0.18, rowSpacing: 0.4, plantSpacing: 0.35,
  },
};

export interface CropLayout {
  rows: number;
  perRow: number;
  capacity: number;
  rowSpacing: number;
  plantSpacing: number;
}

/** Deterministic plant grid: narrow parallel rows, at most 5000 plants per plot. */
export function cropLayout(crop: CropKind, bounds: FieldBounds): CropLayout {
  const width = Math.max(0.5, bounds.width);
  const depth = Math.max(0.5, bounds.depth);
  const style = CROP_STYLES[crop];
  const rows = clamp(Math.round(depth / style.rowSpacing), 2, 100);
  let perRow = clamp(Math.round(width / style.plantSpacing), 2, 120);
  while (rows * perRow > 5000 && perRow > 2) perRow -= 1;
  return {
    rows,
    perRow,
    capacity: rows * perRow,
    rowSpacing: depth / rows,
    plantSpacing: width / perRow,
  };
}

const SOIL_COLORS: Record<FieldStage, number> = {
  idle: 0x648349,
  cultivated: 0x5b402d,
  seeded: 0x674a32,
  growing: 0x554a30,
  ready: 0x6b6035,
  harvested: 0x776247,
};

const dummy = new THREE.Object3D();
const colorA = new THREE.Color();
const colorB = new THREE.Color();

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

class FieldView {
  readonly group = new THREE.Group();
  private readonly plotMaterial: THREE.MeshStandardMaterial;
  private readonly plot: THREE.Mesh;
  private readonly furrows: THREE.InstancedMesh;
  private readonly stalks: THREE.InstancedMesh;
  private readonly heads: THREE.InstancedMesh;
  private readonly leaves: THREE.InstancedMesh;
  private readonly cobs: THREE.InstancedMesh;
  private readonly mowCircles: THREE.InstancedMesh;
  private readonly bales: THREE.InstancedMesh;
  private readonly fencePosts: THREE.InstancedMesh;
  private readonly fenceRails: THREE.InstancedMesh;
  private readonly accessPath: THREE.Mesh | null;
  private readonly rows: number;
  private readonly perRow: number;
  private readonly capacity: number;
  private readonly jitter: Float32Array;
  private readonly scaleJitter: Float32Array;
  private readonly x0: number;
  private readonly z0: number;
  private readonly width: number;
  private readonly depth: number;
  private readonly mowPositions: Array<[number, number, number]> = [];
  private key = '';

  constructor(snapshot: FieldSnapshot, private readonly assets: WorldAssets, layout: WorldLayout) {
    const { x, z, width, depth } = snapshot.bounds;
    this.x0 = x;
    this.z0 = z;
    this.width = Math.max(0.5, width);
    this.depth = Math.max(0.5, depth);
    const plantGrid = cropLayout(snapshot.crop, snapshot.bounds);
    this.rows = plantGrid.rows;
    this.perRow = plantGrid.perRow;
    this.capacity = plantGrid.capacity;
    const rng = createRng(hashString(snapshot.id) ^ 0x9e3779b9);
    this.jitter = new Float32Array(this.capacity);
    this.scaleJitter = new Float32Array(this.capacity);
    for (let i = 0; i < this.capacity; i += 1) {
      this.jitter[i] = rng();
      this.scaleJitter[i] = 0.85 + rng() * 0.3;
    }
    for (let i = 0; i < 8; i += 1) {
      this.mowPositions.push([
        this.x0 + 4 + rng() * Math.max(1, this.width - 8),
        3 + rng() * 3,
        this.z0 + 4 + rng() * Math.max(1, this.depth - 8),
      ]);
    }

    this.group.name = `field-${snapshot.id}`;
    this.plotMaterial = new THREE.MeshStandardMaterial({ color: SOIL_COLORS.idle, roughness: 1 });
    this.plot = new THREE.Mesh(assets.unitBox, this.plotMaterial);
    this.plot.name = 'plot';
    this.plot.position.set(this.x0 + this.width / 2, FIELD_TOP - 0.15, this.z0 + this.depth / 2);
    this.plot.scale.set(this.width, 0.3, this.depth);
    this.plot.receiveShadow = true;
    this.group.add(this.plot);

    this.furrows = new THREE.InstancedMesh(assets.unitBox, assets.furrow, this.rows);
    this.furrows.name = 'furrows';
    this.furrows.receiveShadow = true;
    this.furrows.castShadow = true;
    this.group.add(this.furrows);

    this.stalks = new THREE.InstancedMesh(assets.stalk, assets.crop, this.capacity);
    this.stalks.name = 'stalks';
    this.stalks.castShadow = true;
    this.group.add(this.stalks);

    this.heads = new THREE.InstancedMesh(assets.head, assets.cropHead, this.capacity);
    this.heads.name = 'heads';
    this.heads.castShadow = true;
    this.group.add(this.heads);

    this.leaves = new THREE.InstancedMesh(assets.leaf, assets.cropLeaf, this.capacity);
    this.leaves.name = 'leaves';
    this.leaves.castShadow = true;
    this.group.add(this.leaves);

    this.cobs = new THREE.InstancedMesh(assets.cob, assets.cropCob, this.capacity);
    this.cobs.name = 'cobs';
    this.cobs.castShadow = true;
    this.group.add(this.cobs);

    this.mowCircles = new THREE.InstancedMesh(assets.mowCircle, assets.mownGrass, this.mowPositions.length);
    this.mowCircles.name = 'mow-circles';
    this.group.add(this.mowCircles);

    this.bales = new THREE.InstancedMesh(assets.bale, assets.silage, 6);
    this.bales.name = 'bales';
    this.bales.castShadow = true;
    this.group.add(this.bales);

    // Perimeter fence with a gate on the road-facing side, plus a gravel lane.
    const centerX = this.x0 + this.width / 2;
    const centerZ = this.z0 + this.depth / 2;
    const gateHalfWidth = 2.2;
    const stepX = Math.max(2.5, Math.min(4, this.width / 8));
    const stepZ = Math.max(2.5, Math.min(4, this.depth / 8));
    const postPositions: Array<[number, number]> = [];
    const railSegments: Array<[number, number, number, number]> = [];
    for (let px = this.x0; px <= this.x0 + this.width + 0.01; px += stepX) {
      postPositions.push([px, this.z0 + this.depth]);
      if (Math.abs(px - centerX) > gateHalfWidth) postPositions.push([px, this.z0]);
    }
    for (let pz = this.z0; pz <= this.z0 + this.depth + 0.01; pz += stepZ) {
      postPositions.push([this.x0, pz], [this.x0 + this.width, pz]);
    }
    for (let px = this.x0; px < this.x0 + this.width - 0.01; px += stepX) {
      const next = Math.min(px + stepX, this.x0 + this.width);
      railSegments.push([px, next, this.z0 + this.depth, this.z0 + this.depth]);
      if (Math.abs((px + next) / 2 - centerX) > gateHalfWidth) {
        railSegments.push([px, next, this.z0, this.z0]);
      }
    }
    for (let pz = this.z0; pz < this.z0 + this.depth - 0.01; pz += stepZ) {
      const next = Math.min(pz + stepZ, this.z0 + this.depth);
      railSegments.push([this.x0, this.x0, pz, next], [this.x0 + this.width, this.x0 + this.width, pz, next]);
    }
    this.fencePosts = new THREE.InstancedMesh(assets.unitBox, assets.woodDark, postPositions.length);
    this.fencePosts.name = 'field-fence-posts';
    this.fencePosts.castShadow = true;
    postPositions.forEach(([px, pz], index) => {
      dummy.position.set(px, FIELD_TOP + 0.75, pz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.18, 1.5, 0.18);
      dummy.updateMatrix();
      this.fencePosts.setMatrixAt(index, dummy.matrix);
    });
    this.fencePosts.instanceMatrix.needsUpdate = true;
    this.group.add(this.fencePosts);

    this.fenceRails = new THREE.InstancedMesh(assets.unitBox, assets.wood, railSegments.length * 2);
    this.fenceRails.name = 'field-fence-rails';
    let railIndex = 0;
    for (const [x1, x2, z1, z2] of railSegments) {
      const length = Math.hypot(x2 - x1, z2 - z1);
      for (const height of [0.55, 1.12]) {
        dummy.position.set((x1 + x2) / 2, FIELD_TOP + height, (z1 + z2) / 2);
        dummy.rotation.set(0, Math.atan2(z2 - z1, x2 - x1), 0);
        dummy.scale.set(length, 0.1, 0.09);
        dummy.updateMatrix();
        this.fenceRails.setMatrixAt(railIndex, dummy.matrix);
        railIndex += 1;
      }
    }
    this.fenceRails.count = railIndex;
    this.fenceRails.instanceMatrix.needsUpdate = true;
    this.group.add(this.fenceRails);

    const northOfRoad = centerZ > layout.mainRoadZ;
    const roadEdge = layout.mainRoadZ + (northOfRoad ? 1 : -1) * layout.roadWidth / 2;
    const fieldEdge = northOfRoad ? this.z0 : this.z0 + this.depth;
    const laneLength = Math.abs(fieldEdge - roadEdge);
    if (laneLength > 0.5) {
      this.accessPath = new THREE.Mesh(assets.unitBox, assets.gravel);
      this.accessPath.name = 'field-access-path';
      this.accessPath.position.set(centerX, 0.09, (fieldEdge + roadEdge) / 2);
      this.accessPath.scale.set(3.4, 0.18, laneLength);
      this.accessPath.receiveShadow = true;
      this.group.add(this.accessPath);
    } else {
      this.accessPath = null;
    }
  }

  /** Returns true when the visual state actually changed. */
  update(snapshot: FieldSnapshot): boolean {
    const progress = clamp(snapshot.progress || 0, 0, 1);
    const bucket = Math.round(progress * 16) / 16;
    const key = [snapshot.stage, snapshot.crop, bucket, this.width, this.depth].join('|');
    if (key === this.key) return false;
    this.key = key;

    this.plotMaterial.color.setHex(SOIL_COLORS[snapshot.stage]);
    const furrowVisible = snapshot.stage === 'cultivated'
      || snapshot.stage === 'seeded'
      || snapshot.stage === 'growing'
      || snapshot.stage === 'ready';
    this.writeFurrows(furrowVisible);
    this.writeCrops(snapshot, progress);
    this.writeMowCircles(snapshot.crop === 'grass' && snapshot.stage !== 'seeded' && snapshot.stage !== 'cultivated');
    this.writeBales(snapshot.stage === 'harvested');
    return true;
  }

  private writeFurrows(visible: boolean): void {
    this.furrows.count = visible ? this.rows : 0;
    if (!visible) return;
    const spacing = this.depth / this.rows;
    for (let row = 0; row < this.rows; row += 1) {
      dummy.position.set(
        this.x0 + this.width / 2,
        FIELD_TOP + 0.035,
        this.z0 + (row + 0.5) * spacing,
      );
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(this.width * 0.96, 0.07, Math.min(0.3, spacing * 0.4));
      dummy.updateMatrix();
      this.furrows.setMatrixAt(row, dummy.matrix);
    }
    this.furrows.instanceMatrix.needsUpdate = true;
  }

  private writeCrops(snapshot: FieldSnapshot, progress: number): void {
    const style = CROP_STYLES[snapshot.crop];
    const stage = snapshot.stage;
    const cropVisible = stage === 'seeded' || stage === 'growing' || stage === 'ready' || stage === 'harvested';
    let height = 0;
    let headHeight = 0;
    let stalkColor = 0x77a24b;
    let headColor = style.headColor;

    if (stage === 'seeded') {
      height = 0.12;
      stalkColor = 0x7a5a3b;
    } else if (stage === 'growing') {
      height = style.height * (0.25 + progress * 0.55);
      headHeight = progress > 0.4 ? style.height * 0.1 * progress : 0;
      stalkColor = snapshot.crop === 'corn' ? style.leafColor : 0x4f8a39;
      colorA.setHex(snapshot.crop === 'corn' ? style.leafColor : 0x79a948)
        .lerp(colorB.setHex(headColor), progress * 0.25);
      headColor = colorA.getHex();
    } else if (stage === 'ready') {
      height = style.height;
      headHeight = style.height * (snapshot.crop === 'corn' ? 0.14 : 0.22);
      stalkColor = snapshot.crop === 'corn' ? style.leafColor : 0x6e9a43;
      if (snapshot.crop === 'corn') headColor = style.tasselColor;
    } else if (stage === 'harvested') {
      height = 0.16;
      stalkColor = 0x9c8352;
    }

    const showLeaves = cropVisible && snapshot.crop === 'corn' && height > 0.3;
    const showCobs = stage === 'ready' && snapshot.crop === 'corn';
    this.stalks.count = cropVisible ? this.capacity : 0;
    this.heads.count = headHeight > 0 ? this.capacity : 0;
    this.leaves.count = showLeaves ? this.capacity : 0;
    this.cobs.count = showCobs ? this.capacity : 0;
    if (!cropVisible) return;

    const plantSpacingX = this.width / this.perRow;
    const plantSpacingZ = this.depth / this.rows;
    for (let i = 0; i < this.capacity; i += 1) {
      const row = Math.floor(i / this.perRow);
      const column = i % this.perRow;
      const jx = (this.jitter[i] - 0.5) * 0.32 * plantSpacingX;
      const jz = (this.jitter[(i + 17) % this.capacity] - 0.5) * 0.32 * plantSpacingZ;
      const x = this.x0 + (column + 0.5) * plantSpacingX + jx;
      const z = this.z0 + (row + 0.5) * plantSpacingZ + jz;
      const plantHeight = height * (1 + (this.scaleJitter[i] - 1) * style.heightVariation);

      dummy.position.set(x, FIELD_TOP + plantHeight / 2, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(style.stalkScale, plantHeight, style.stalkScale);
      dummy.updateMatrix();
      this.stalks.setMatrixAt(i, dummy.matrix);
      colorA.setHex(stalkColor).multiplyScalar(0.85 + this.jitter[i] * 0.3);
      this.stalks.setColorAt(i, colorA);

      if (headHeight > 0) {
        const effectiveHead = headHeight * this.scaleJitter[i];
        dummy.position.set(x, FIELD_TOP + plantHeight + effectiveHead / 2 - 0.05, z);
        dummy.rotation.set(0, this.jitter[i] * Math.PI, 0);
        dummy.scale.set(style.headScale, effectiveHead, style.headScale);
        dummy.updateMatrix();
        this.heads.setMatrixAt(i, dummy.matrix);
        colorB.setHex(headColor).multiplyScalar(0.88 + this.scaleJitter[i] * 0.18);
        this.heads.setColorAt(i, colorB);
      }

      if (showLeaves) {
        const leafBase = plantHeight * (0.45 + this.jitter[(i + 5) % this.capacity] * 0.25);
        dummy.position.set(x, FIELD_TOP + leafBase, z);
        dummy.rotation.set(0, this.jitter[i] * Math.PI * 2, (this.jitter[i] - 0.5) * 0.9);
        dummy.scale.set(1.1, Math.min(1.3, plantHeight * 0.42), 0.12);
        dummy.updateMatrix();
        this.leaves.setMatrixAt(i, dummy.matrix);
        colorA.setHex(style.leafColor).multiplyScalar(0.8 + this.jitter[(i + 3) % this.capacity] * 0.35);
        this.leaves.setColorAt(i, colorA);
      }

      if (showCobs) {
        dummy.position.set(x + 0.12, FIELD_TOP + plantHeight * 0.55, z);
        dummy.rotation.set(0, 0, 0.25 + this.jitter[i] * 0.2);
        dummy.scale.set(1, Math.min(0.5, plantHeight * 0.17), 1);
        dummy.updateMatrix();
        this.cobs.setMatrixAt(i, dummy.matrix);
        colorB.setHex(style.cobColor).multiplyScalar(0.9 + this.scaleJitter[i] * 0.12);
        this.cobs.setColorAt(i, colorB);
      }
    }
    this.stalks.instanceMatrix.needsUpdate = true;
    if (this.stalks.instanceColor) this.stalks.instanceColor.needsUpdate = true;
    if (headHeight > 0) {
      this.heads.instanceMatrix.needsUpdate = true;
      if (this.heads.instanceColor) this.heads.instanceColor.needsUpdate = true;
    }
    if (showLeaves) {
      this.leaves.instanceMatrix.needsUpdate = true;
      if (this.leaves.instanceColor) this.leaves.instanceColor.needsUpdate = true;
    }
    if (showCobs) {
      this.cobs.instanceMatrix.needsUpdate = true;
      if (this.cobs.instanceColor) this.cobs.instanceColor.needsUpdate = true;
    }
  }

  private writeMowCircles(visible: boolean): void {
    this.mowCircles.count = visible ? this.mowPositions.length : 0;
    if (!visible) return;
    this.mowPositions.forEach(([x, radius, z], index) => {
      dummy.position.set(x, FIELD_TOP + 0.035, z);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.scale.set(radius, radius, 1);
      dummy.updateMatrix();
      this.mowCircles.setMatrixAt(index, dummy.matrix);
    });
    this.mowCircles.instanceMatrix.needsUpdate = true;
  }

  private writeBales(visible: boolean): void {
    this.bales.count = visible ? 4 : 0;
    if (!visible) return;
    for (let i = 0; i < 4; i += 1) {
      dummy.position.set(
        this.x0 + ((i + 1) * this.width) / 5,
        FIELD_TOP + 0.42,
        this.z0 + this.depth - 0.8,
      );
      dummy.rotation.set(Math.PI / 2, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      this.bales.setMatrixAt(i, dummy.matrix);
    }
    this.bales.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.plotMaterial.dispose();
  }
}

export interface FieldLayer {
  object: THREE.Group;
  /** Creates/updates/removes plots to match the snapshot; returns changed field ids. */
  sync(snapshot: GameSnapshot): string[];
  /** Adds or refreshes a field and keeps it alive until remove() is called. */
  ensure(field: FieldSnapshot): void;
  /** Explicitly removes an expansion field. */
  remove(id: string): boolean;
  /** Number of live field plots. */
  readonly count: number;
  dispose(): void;
}

export function createFieldLayer(assets: WorldAssets, layout: WorldLayout): FieldLayer {
  const object = new THREE.Group();
  object.name = 'world-fields';
  const views = new Map<string, FieldView>();
  const pinned = new Set<string>();

  return {
    object,
    get count() {
      return views.size;
    },
    ensure(field) {
      pinned.add(field.id);
      let view = views.get(field.id);
      if (!view) {
        view = new FieldView(field, assets, layout);
        views.set(field.id, view);
        object.add(view.group);
      }
      view.update(field);
    },
    remove(id) {
      pinned.delete(id);
      const view = views.get(id);
      if (!view) return false;
      view.dispose();
      views.delete(id);
      return true;
    },
    sync(snapshot) {
      const seen = new Set<string>();
      const changed: string[] = [];
      for (const field of snapshot.fields) {
        seen.add(field.id);
        let view = views.get(field.id);
        if (!view) {
          view = new FieldView(field, assets, layout);
          views.set(field.id, view);
          object.add(view.group);
        }
        if (view.update(field)) changed.push(field.id);
      }
      for (const [id, view] of views) {
        if (!seen.has(id) && !pinned.has(id)) {
          view.dispose();
          views.delete(id);
        }
      }
      return changed;
    },
    dispose() {
      for (const view of views.values()) view.dispose();
      views.clear();
      pinned.clear();
      object.removeFromParent();
    },
  };
}
