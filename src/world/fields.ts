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
import type { CropKind, FieldSnapshot, FieldStage, GameSnapshot } from '../types';
import type { WorldAssets } from './assets';
import { createRng, hashString } from './random';

const FIELD_TOP = 0.2;

interface CropStyle {
  height: number;
  stalkScale: number;
  headScale: number;
  headColor: number;
}

const CROP_STYLES: Record<CropKind, CropStyle> = {
  wheat: { height: 1.3, stalkScale: 1, headScale: 1.6, headColor: 0xd9bb62 },
  corn: { height: 2.1, stalkScale: 1.5, headScale: 2.3, headColor: 0xe5c94f },
  grass: { height: 0.8, stalkScale: 0.7, headScale: 1.1, headColor: 0x9ac45f },
};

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
  private readonly bales: THREE.InstancedMesh;
  private readonly rows: number;
  private readonly perRow: number;
  private readonly capacity: number;
  private readonly jitter: Float32Array;
  private readonly scaleJitter: Float32Array;
  private readonly x0: number;
  private readonly z0: number;
  private readonly width: number;
  private readonly depth: number;
  private key = '';

  constructor(snapshot: FieldSnapshot, private readonly assets: WorldAssets) {
    const { x, z, width, depth } = snapshot.bounds;
    this.x0 = x;
    this.z0 = z;
    this.width = Math.max(0.5, width);
    this.depth = Math.max(0.5, depth);
    this.rows = clamp(Math.round(this.depth / 0.7), 2, 64);
    this.perRow = clamp(Math.round(this.width / 0.5), 2, 80);
    this.capacity = Math.min(this.rows * this.perRow, 5000);
    const rng = createRng(hashString(snapshot.id) ^ 0x9e3779b9);
    this.jitter = new Float32Array(this.capacity);
    this.scaleJitter = new Float32Array(this.capacity);
    for (let i = 0; i < this.capacity; i += 1) {
      this.jitter[i] = rng();
      this.scaleJitter[i] = 0.85 + rng() * 0.3;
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

    this.bales = new THREE.InstancedMesh(assets.bale, assets.silage, 6);
    this.bales.name = 'bales';
    this.bales.castShadow = true;
    this.group.add(this.bales);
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
      stalkColor = 0x4f8a39;
      colorA.setHex(0x79a948).lerp(colorB.setHex(style.headColor), progress * 0.25).getHex();
      headColor = colorA.getHex();
    } else if (stage === 'ready') {
      height = style.height;
      headHeight = style.height * 0.22;
      stalkColor = 0x6e9a43;
    } else if (stage === 'harvested') {
      height = 0.16;
      stalkColor = 0x9c8352;
    }

    this.stalks.count = cropVisible ? this.capacity : 0;
    this.heads.count = headHeight > 0 ? this.capacity : 0;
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
      const plantHeight = height * this.scaleJitter[i];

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
    }
    this.stalks.instanceMatrix.needsUpdate = true;
    if (this.stalks.instanceColor) this.stalks.instanceColor.needsUpdate = true;
    if (headHeight > 0) {
      this.heads.instanceMatrix.needsUpdate = true;
      if (this.heads.instanceColor) this.heads.instanceColor.needsUpdate = true;
    }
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
  /** Number of live field plots. */
  readonly count: number;
  dispose(): void;
}

export function createFieldLayer(assets: WorldAssets): FieldLayer {
  const object = new THREE.Group();
  object.name = 'world-fields';
  const views = new Map<string, FieldView>();

  return {
    object,
    get count() {
      return views.size;
    },
    sync(snapshot) {
      const seen = new Set<string>();
      const changed: string[] = [];
      for (const field of snapshot.fields) {
        seen.add(field.id);
        let view = views.get(field.id);
        if (!view) {
          view = new FieldView(field, assets);
          views.set(field.id, view);
          object.add(view.group);
        }
        if (view.update(field)) changed.push(field.id);
      }
      for (const [id, view] of views) {
        if (!seen.has(id)) {
          view.dispose();
          views.delete(id);
        }
      }
      return changed;
    },
    dispose() {
      for (const view of views.values()) view.dispose();
      views.clear();
      object.removeFromParent();
    },
  };
}
